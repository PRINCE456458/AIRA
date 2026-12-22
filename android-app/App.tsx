import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, Animated, AppState, FlatList, KeyboardAvoidingView, Platform, SafeAreaView,
  ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { Image, Alert } from "react-native";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import * as Crypto from "expo-crypto";
import * as Speech from "expo-speech";
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from "expo-speech-recognition";

type Message = { role: "user" | "assistant"; content: string; image?: string };
const MODES = ["aira", "study", "coder", "friend", "builder", "repair"] as const;
type AiMode = typeof MODES[number];
type Chat = { id: string; title: string; mode: string; updated: number; pinned: boolean; project_id?: string | null };
type Project = { id: string; name: string; instructions: string; created: number; updated: number; chats?: number };
type Profile = { email?: string | null; name?: string };
const TOKEN_KEY = "aira.native.session";
const API_BASE = (process.env.EXPO_PUBLIC_AIRA_API_URL || "https://YOUR-AIRA-DOMAIN").replace(/\/$/, "");

async function api(path: string, options: RequestInit = {}, token?: string) {
  if (API_BASE.includes("YOUR-AIRA-DOMAIN")) {
    throw new Error("AIRA API URL set karo: android-app/.env file mein EXPO_PUBLIC_AIRA_API_URL.");
  }
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-AIRA-Client": "native",
    ...(options.headers as Record<string, string> || {})
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(API_BASE + path, { ...options, headers });
  const type = response.headers.get("content-type") || "";
  const body = type.includes("application/json") ? await response.json() : await response.text();
  if (!response.ok) {
    const message = typeof body === "string" ? body : body.error || "Request failed. Please try again.";
    throw new Error(message);
  }
  return body;
}

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<Message[]>([
    { role: "assistant", content: "Hello! Main AIRA hoon. Aaj kis cheez mein help karun?" }
  ]);
  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState(false);
  const [aiMode, setAiMode] = useState<AiMode>("aira");
  const [modeOpen, setModeOpen] = useState(false);
  const [searchOn, setSearchOn] = useState(false);
  const [chats, setChats] = useState<Chat[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [chatId, setChatId] = useState<string | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [historyQuery, setHistoryQuery] = useState("");
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [projects, setProjects] = useState<Project[]>([]);
  const [historyTab, setHistoryTab] = useState<"chats" | "projects">("chats");
  const [projectName, setProjectName] = useState("");
  const [projectRenameId, setProjectRenameId] = useState<string | null>(null);
  const [projectRenameName, setProjectRenameName] = useState("");
  const [moveChatId, setMoveChatId] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState<number | null>(null);
  const [voiceMode, setVoiceMode] = useState(false);
  const voiceModeRef = useRef(false);
  const [voiceLanguage, setVoiceLanguage] = useState<"en-IN" | "hi-IN">("en-IN");
  const [voicePanel, setVoicePanel] = useState(false);
  const [livePhase, setLivePhase] = useState<"off" | "listen" | "thinking" | "speaking">("off");
  const liveRef = useRef(false);
  const liveTurn = useRef(false);
  const liveSend = useRef<(text: string) => void>(() => {});
  const liveListen = useRef<() => void>(() => {});
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (livePhase === "off") { pulse.setValue(1); return; }
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1.18, duration: 650, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true })
    ]));
    animation.start();
    return () => { animation.stop(); pulse.setValue(1); };
  }, [livePhase, pulse]);
  const speechVersion = useRef(0);
  const [listening, setListening] = useState(false);
  const [voicePreview, setVoicePreview] = useState("");
  const voiceActive = useRef(false);
  const voiceRequest = useRef(0);
  const voiceBase = useRef("");
  const voiceFinal = useRef("");
  const voiceInterim = useRef("");
  function voiceText() {
    return [voiceBase.current, voiceFinal.current, voiceInterim.current].filter(Boolean).join(" ");
  }
  function cancelVoice() {
    voiceRequest.current += 1;
    const active = voiceActive.current;
    voiceActive.current = false;
    if (active) ExpoSpeechRecognitionModule.abort();
    setListening(false); setVoicePreview("");
  }
  useSpeechRecognitionEvent("result", event => {
    if (!voiceActive.current) return;
    const transcript = event.results[0]?.transcript?.trim() || "";
    if (event.isFinal) {
      voiceFinal.current = [voiceFinal.current, transcript].filter(Boolean).join(" ");
      voiceInterim.current = "";
    } else { voiceInterim.current = transcript; }
    setVoicePreview(voiceText());
  });
  useSpeechRecognitionEvent("end", () => {
    if (!voiceActive.current) return;
    const text = voiceText();
    voiceActive.current = false;
    setDraft(text); setListening(false); setVoicePreview("");
    if (liveRef.current && liveTurn.current) {
      liveTurn.current = false;
      if (text.trim()) { setLivePhase("thinking"); liveSend.current(text); }
      else { liveRef.current = false; setLivePhase("off"); }
    }
  });
  useSpeechRecognitionEvent("error", event => {
    if (!voiceActive.current) return;
    if (event.error !== "aborted") setHistoryError("Voice input: " + event.message);
    if (liveRef.current) { liveRef.current = false; liveTurn.current = false; setLivePhase("off"); }
  });
  async function toggleVoice() {
    if (voiceActive.current) {
      ExpoSpeechRecognitionModule.stop();
      return;
    }
    if (sending || picking) return;
    const request = ++voiceRequest.current;
    setHistoryError("");
    try {
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (request !== voiceRequest.current) return;
      if (!permission.granted) {
        if (liveRef.current) { liveRef.current = false; setLivePhase("off"); }
        setHistoryError("Microphone permission is required for voice input. Enable it in Android settings if needed.");
        return;
      }
      stopSpeech();
      voiceBase.current = draft.trim(); voiceFinal.current = ""; voiceInterim.current = "";
      voiceActive.current = true; liveTurn.current = liveRef.current; setListening(true); setVoicePreview(draft);
      ExpoSpeechRecognitionModule.start({ lang: voiceLanguage, interimResults: true, continuous: false });
    } catch (e) {
      voiceActive.current = false; setListening(false); setVoicePreview("");
      if (liveRef.current) { liveRef.current = false; setLivePhase("off"); }
      setHistoryError(e instanceof Error ? e.message : "Voice input could not start.");
    }
  }
  function endLive() {
    liveRef.current = false; liveTurn.current = false; setLivePhase("off");
    cancelVoice(); stopSpeech();
  }
  const listRef = useRef<FlatList<Message>>(null);
  function stopSpeech() {
    speechVersion.current += 1;
    setSpeaking(null);
    void Speech.stop();
  }
  function readReply(content: string, index: number) {
    if (speaking === index) { if (liveRef.current) endLive(); else stopSpeech(); return; }
    const version = ++speechVersion.current;
    if (liveRef.current) setLivePhase("speaking");
    setSpeaking(index);
    void Speech.stop().then(() => {
      if (speechVersion.current !== version) return;
      const finish = () => { if (speechVersion.current === version) { setSpeaking(null); if (liveRef.current) setLivePhase("listen"); } };
      Speech.speak(content, { language: voiceLanguage, onDone: finish, onStopped: finish, onError: finish });
    }).catch(() => { if (speechVersion.current === version) setSpeaking(null); });
  }
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      if (state !== "active" && liveRef.current) endLive();
    });
    return () => subscription.remove();
  }, []);
  liveSend.current = (text) => { void sendMessage(text); };
  liveListen.current = () => { void toggleVoice(); };
  useEffect(() => {
    if (livePhase === "listen" && liveRef.current && !listening && !sending && speaking === null) {
      liveListen.current();
    }
  }, [livePhase, listening, sending, speaking]);
  useEffect(() => () => { liveRef.current = false; voiceRequest.current += 1; if (voiceActive.current) { voiceActive.current = false; ExpoSpeechRecognitionModule.abort(); } speechVersion.current += 1; void Speech.stop(); }, []);

  useEffect(() => {
    (async () => {
      try {
        const saved = await SecureStore.getItemAsync(TOKEN_KEY);
        if (!saved) return;
        const me = await api("/api/me", {}, saved);
        if (!me.email) { await SecureStore.deleteItemAsync(TOKEN_KEY); return; }
        setToken(saved); setProfile(me);
      } catch { await SecureStore.deleteItemAsync(TOKEN_KEY); }
    })();
  }, []);

  async function authenticate() {
    setError("");
    if (!email.trim() || !password) { setError("Email aur password dono enter karo."); return; }
    setBusy(true);
    try {
      const result = await api(mode === "login" ? "/api/login" : "/api/signup", {
        method: "POST",
        body: JSON.stringify({ email: email.trim().toLowerCase(), password })
      });
      if (!result.session_token) throw new Error("Server ne native session nahi diya. Backend update deploy hua hai ya nahi check karo.");
      await SecureStore.setItemAsync(TOKEN_KEY, result.session_token);
      const me = await api("/api/me", {}, result.session_token);
      setToken(result.session_token); setProfile(me); setPassword("");
    } catch (e) { setError(e instanceof Error ? e.message : "Sign-in failed."); }
    finally { setBusy(false); }
  }

  async function googleSignIn() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const verifier = Array.from(await Crypto.getRandomBytesAsync(32), x => x.toString(16).padStart(2, "0")).join("");
      const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 });
      const challenge = digest.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      if (API_BASE.includes("YOUR-AIRA-DOMAIN")) throw new Error("Set the AIRA API URL first.");
      const result = await WebBrowser.openAuthSessionAsync(API_BASE + "/auth/google?native_challenge=" + encodeURIComponent(challenge), "aira://auth");
      if (result.type !== "success") return;
      const match = result.url.match(/[?&]code=([A-Za-z0-9_-]{43})(?:&|$)/);
      if (!match) throw new Error("Google sign-in was not completed.");
      const session = await api("/api/auth/google/exchange", { method: "POST", body: JSON.stringify({ code: match[1], verifier }) });
      if (!session.session_token) throw new Error("Server did not return a native session.");
      const me = await api("/api/me", {}, session.session_token);
      await SecureStore.setItemAsync(TOKEN_KEY, session.session_token);
      setToken(session.session_token); setProfile(me); setPassword("");
    } catch (e) { setError(e instanceof Error ? e.message : "Google sign-in failed."); }
    finally { setBusy(false); }
  }

  async function refreshHistory() {
    if (!token) return;
    setHistoryBusy(true); setHistoryError("");
    try { const [result, projectResult] = await Promise.all([api("/api/chats", {}, token), api("/api/projects", {}, token)]); setChats(result.chats || []); setProjects(projectResult.projects || []); }
    catch (e) { setHistoryError(e instanceof Error ? e.message : "History load failed."); }
    finally { setHistoryBusy(false); }
  }
  function newChat() {
    endLive(); cancelVoice(); stopSpeech();
    setChatId(null); setDraft(""); setAttachment(null); setHistoryOpen(false); setHistoryError(""); setModeOpen(false);
    setMessages([{ role: "assistant", content: "Hello! Main AIRA hoon. Aaj kis cheez mein help karun?" }]);
  }
  async function openChat(id: string) {
    if (!token || sending || picking) return;
    endLive(); cancelVoice(); stopSpeech();
    setHistoryBusy(true); setHistoryError("");
    try { const result = await api("/api/chats/" + id, {}, token);
      setMessages(result.messages || []); setAiMode(MODES.includes(result.mode) ? result.mode : "aira"); setChatId(id); setDraft(""); setAttachment(null); setHistoryOpen(false);
    } catch (e) { setHistoryError(e instanceof Error ? e.message : "Chat load failed."); }
    finally { setHistoryBusy(false); }
  }
  async function organizeChat(id: string, pinned: boolean) {
    if (!token || historyBusy) return;
    setHistoryBusy(true); setHistoryError("");
    try {
      await api("/api/chats/" + encodeURIComponent(id) + "/organize", { method: "PATCH", body: JSON.stringify({ pinned }) }, token);
      setChats(current => current.map(chat => chat.id === id ? { ...chat, pinned } : chat)
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated - a.updated));
    } catch (e) { setHistoryError(e instanceof Error ? e.message : "Chat could not be updated."); }
    finally { setHistoryBusy(false); }
  }
  async function saveChatTitle() {
    if (!token || !renameId) return;
    const title = renameTitle.trim();
    if (!title || title.length > 60) { setHistoryError("Title 1 se 60 characters ke beech hona chahiye."); return; }
    setHistoryBusy(true); setHistoryError("");
    try {
      await api("/api/chats/" + encodeURIComponent(renameId) + "/title", { method: "PATCH", body: JSON.stringify({ title }) }, token);
      setChats(current => current.map(chat => chat.id === renameId ? { ...chat, title } : chat));
      setRenameId(null); setRenameTitle("");
    } catch (e) { setHistoryError(e instanceof Error ? e.message : "Chat rename nahi hui."); }
    finally { setHistoryBusy(false); }
  }
  function confirmDeleteChat(chat: Chat) {
    Alert.alert("Delete chat?", '"' + chat.title + '" permanently delete ho jayegi.', [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => { void deleteChat(chat); } }
    ]);
  }
  async function deleteChat(chat: Chat) {
    if (!token || historyBusy) return;
    setHistoryBusy(true); setHistoryError("");
    try {
      await api("/api/chats/" + encodeURIComponent(chat.id), { method: "DELETE" }, token);
      setChats(current => current.filter(item => item.id !== chat.id));
      if (chatId === chat.id) {
        endLive(); cancelVoice(); stopSpeech();
        setChatId(null); setDraft(""); setAttachment(null);
        setMessages([{ role: "assistant", content: "Hello! Main AIRA hoon. Aaj kis cheez mein help karun?" }]);
      }
      if (renameId === chat.id) { setRenameId(null); setRenameTitle(""); }
    } catch (e) { setHistoryError(e instanceof Error ? e.message : "Chat delete nahi hui."); }
    finally { setHistoryBusy(false); }
  }
  async function createProject() {
    const name = projectName.trim();
    if (!name || name.length > 60 || !token || historyBusy) return;
    setHistoryBusy(true); setHistoryError("");
    try {
      const result = await api("/api/projects", { method: "POST", body: JSON.stringify({ name }) }, token);
      setProjects(current => [result.project, ...current]); setProjectName("");
    } catch (e) { setHistoryError(e instanceof Error ? e.message : "Project create nahi hua."); }
    finally { setHistoryBusy(false); }
  }
  async function saveProjectName() {
    if (!token || !projectRenameId || historyBusy) return;
    const name = projectRenameName.trim();
    if (!name || name.length > 60) { setHistoryError("Project name 1 se 60 characters ka hona chahiye."); return; }
    setHistoryBusy(true); setHistoryError("");
    try {
      const result = await api("/api/projects/" + encodeURIComponent(projectRenameId), { method: "PATCH", body: JSON.stringify({ name }) }, token);
      setProjects(current => current.map(p => p.id === projectRenameId ? { ...p, ...result.project } : p));
      setProjectRenameId(null); setProjectRenameName("");
    } catch (e) { setHistoryError(e instanceof Error ? e.message : "Project rename nahi hua."); }
    finally { setHistoryBusy(false); }
  }
  function confirmDeleteProject(project: Project) {
    Alert.alert("Delete project?", "Project delete hoga, lekin uske chats safe rahenge aur unfiled ho jayenge.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete project", style: "destructive", onPress: () => { void deleteProject(project); } }
    ]);
  }
  async function deleteProject(project: Project) {
    if (!token || historyBusy) return;
    setHistoryBusy(true); setHistoryError("");
    try {
      await api("/api/projects/" + encodeURIComponent(project.id), { method: "DELETE" }, token);
      setProjects(current => current.filter(p => p.id !== project.id));
      setChats(current => current.map(c => c.project_id === project.id ? { ...c, project_id: null } : c));
      if (projectRenameId === project.id) setProjectRenameId(null);
    } catch (e) { setHistoryError(e instanceof Error ? e.message : "Project delete nahi hua."); }
    finally { setHistoryBusy(false); }
  }
  async function moveChatToProject(chat: Chat, projectId: string | null) {
    if (!token || historyBusy) return;
    setHistoryBusy(true); setHistoryError("");
    try {
      await api("/api/chats/" + encodeURIComponent(chat.id), { method: "PATCH", body: JSON.stringify({ project_id: projectId }) }, token);
      setChats(current => current.map(c => c.id === chat.id ? { ...c, project_id: projectId } : c));
      if (projectId) setProjects(current => current.map(p => p.id === projectId ? { ...p, chats: (p.chats || 0) + (chat.project_id ? 0 : 1) } : p));
      else if (chat.project_id) setProjects(current => current.map(p => p.id === chat.project_id ? { ...p, chats: Math.max(0, (p.chats || 0) - 1) } : p));
    } catch (e) { setHistoryError(e instanceof Error ? e.message : "Chat move nahi hui."); }
    finally { setHistoryBusy(false); }
  }
  async function pickPhoto(camera: boolean) {
    if (picking || sending) return;
    setPicking(true); setHistoryError("");
    try {
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) { Alert.alert("Camera permission", "Camera access is needed to take a photo."); return; }
      }
      const result = camera ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const scale = Math.min(1, 1280 / Math.max(asset.width, asset.height));
      const resized = await manipulateAsync(asset.uri, [{ resize: { width: Math.max(1, Math.round(asset.width * scale)), height: Math.max(1, Math.round(asset.height * scale)) } }], { compress: 0.75, format: SaveFormat.JPEG, base64: true });
      if (!resized.base64 || resized.base64.length > 1900000) throw new Error("Photo too large. Choose a smaller image.");
      setAttachment("data:image/jpeg;base64," + resized.base64);
    } catch (e) { setHistoryError(e instanceof Error ? e.message : "Photo could not be attached."); }
    finally { setPicking(false); }
  }
  function choosePhoto() {
    Alert.alert("Attach photo", "Choose a source", [
      { text: "Gallery", onPress: () => { void pickPhoto(false); } },
      { text: "Camera", onPress: () => { void pickPhoto(true); } },
      { text: "Cancel", style: "cancel" }
    ]);
  }
  async function sendMessage(override?: string) {
    const text = (override ?? draft).trim();
    if ((!text && !attachment) || !token || sending || picking || voiceActive.current) return;
    const id = chatId || Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
    setChatId(id);
    const next: Message[] = [...messages, { role: "user", content: text || "Describe this picture.", ...(attachment ? { image: attachment } : {}) }];
    setMessages(next); setDraft(""); setAttachment(null); setHistoryError(""); setSending(true);
    try {
      const answer = await api("/api/chat", {
        method: "POST",
        body: JSON.stringify({ mode: aiMode, search: searchOn, image: attachment || undefined, messages: next.map(m => ({ role: m.role, content: m.content })) })
      }, token);
      const completed: Message[] = [...next, { role: "assistant", content: String(answer).trim() || "AIRA returned an empty response." }];
      setMessages(completed);
      if (voiceModeRef.current || liveRef.current) readReply(completed[completed.length - 1].content, completed.length - 1);
      try { await api("/api/chats/" + id, { method: "PUT", body: JSON.stringify({ title: next.find(m => m.role === "user")?.content.slice(0, 60) || "New chat", mode: aiMode, messages: completed.map(({ role, content }) => ({ role, content })) }) }, token); }
      catch (e) { setHistoryError("Chat save failed: " + (e instanceof Error ? e.message : "Try again.")); }
    } catch (e) {
      if (liveRef.current) { liveRef.current = false; setLivePhase("off"); }
      setMessages(current => [...current, { role: "assistant", content: e instanceof Error ? e.message : "AIRA could not reply." }]);
    } finally { setSending(false); setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80); }
  }

  async function signOut() {
    endLive(); cancelVoice(); stopSpeech(); voiceModeRef.current = false; setVoiceMode(false); setVoicePanel(false);
    try { if (token) await api("/api/logout", { method: "POST", body: "{}" }, token); } catch {}
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    setAttachment(null); setToken(null); setProfile(null); setAiMode("aira"); setModeOpen(false); setSearchOn(false); setChatId(null); setChats([]); setHistoryOpen(false); setHistoryError("");
    setMessages([{ role: "assistant", content: "You are signed out. Log in to continue." }]);
  }

  if (!token) return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.authWrap} keyboardShouldPersistTaps="handled">
        <View style={styles.brandMark}><Text style={styles.brandMarkText}>A</Text></View>
        <Text style={styles.brand}>AIRA</Text>
        <Text style={styles.tagline}>YOUR PERSONAL AI WORKSPACE</Text>
        <Text style={styles.heading}>{mode === "login" ? "Welcome back." : "Create your account."}</Text>
        <Text style={styles.subheading}>Sign in to your AIRA account. Your website and app use the same account.</Text>
        <View style={styles.card}>
          <Text style={styles.label}>EMAIL ADDRESS</Text>
          <TextInput value={email} onChangeText={setEmail} placeholder="name@example.com" placeholderTextColor="#9C9588" autoCapitalize="none" keyboardType="email-address" autoComplete="email" style={styles.input} />
          <Text style={styles.label}>PASSWORD</Text>
          <TextInput value={password} onChangeText={setPassword} placeholder="Enter your password" placeholderTextColor="#9C9588" secureTextEntry autoCapitalize="none" style={styles.input} />
          {!!error && <Text style={styles.error}>{error}</Text>}
          <TouchableOpacity style={[styles.primary, busy && styles.disabled]} onPress={authenticate} disabled={busy}>
            {busy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryText}>{mode === "login" ? "Log in to AIRA" : "Create account"}</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={[styles.input, { alignItems: "center", justifyContent: "center" }]} onPress={googleSignIn} disabled={busy} accessibilityRole="button">
            <Text style={styles.switchText}>Continue with Google</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); }}>
            <Text style={styles.switchText}>{mode === "login" ? "New to AIRA? Create an account" : "Already have an account? Log in"}</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.footnote}>Secure sign-in · Same AIRA account · Native Android experience</Text>
      </ScrollView>
    </SafeAreaView>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView style={styles.chatRoot} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.header}>
          <View style={styles.headerBrand}><View style={styles.smallMark}><Text style={styles.smallMarkText}>A</Text></View><View><Text style={styles.headerTitle}>AIRA</Text><Text style={styles.headerSub}>PERSONAL AI WORKSPACE</Text></View></View>
          <TouchableOpacity onPress={newChat} disabled={sending || picking} accessibilityRole="button" accessibilityLabel="Start a new chat"><Text style={styles.signOut}>＋ New</Text></TouchableOpacity>
          <TouchableOpacity onPress={() => { setHistoryOpen(!historyOpen); if (!historyOpen) refreshHistory(); }} disabled={sending}><Text style={styles.signOut}>History</Text></TouchableOpacity>
          <TouchableOpacity onPress={signOut} disabled={sending}><Text style={styles.signOut}>Sign out</Text></TouchableOpacity>
        </View>
        {historyOpen && <View style={styles.historyPanel}>
          <View style={styles.historyTop}>
            <Text style={styles.historyHeading}>Workspace</Text>
            <TouchableOpacity onPress={newChat}><Text style={styles.signOut}>＋ New chat</Text></TouchableOpacity>
          </View>
          <View style={styles.historyTabs}>
            <TouchableOpacity onPress={() => setHistoryTab("chats")} style={[styles.historyTab, historyTab === "chats" && styles.historyTabActive]}><Text style={[styles.historyTabText, historyTab === "chats" && styles.historyTabTextActive]}>Chats</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => setHistoryTab("projects")} style={[styles.historyTab, historyTab === "projects" && styles.historyTabActive]}><Text style={[styles.historyTabText, historyTab === "projects" && styles.historyTabTextActive]}>Projects · {projects.length}</Text></TouchableOpacity>
          </View>
          {historyTab === "chats" ? <>
            <TextInput value={historyQuery} onChangeText={setHistoryQuery} placeholder="Search your chats…" placeholderTextColor="#9C9588" style={styles.historySearch} autoCapitalize="none" />
            {historyBusy && <ActivityIndicator color="#806B4D" />}
            {!!historyError && <Text style={styles.error}>{historyError}</Text>}
            <ScrollView style={styles.historyList} keyboardShouldPersistTaps="handled">
              {chats.filter(c => c.title.toLowerCase().includes(historyQuery.trim().toLowerCase())).map(c => (
                <View key={c.id} style={styles.historyItem}>
                  <TouchableOpacity onPress={() => openChat(c.id)} style={styles.historyOpen} disabled={historyBusy}>
                    <Text style={styles.historyChatTitle} numberOfLines={1}>{c.pinned ? "★ " : ""}{c.title}</Text>
                    <Text style={styles.historyMeta}>{new Date(c.updated * 1000).toLocaleDateString()} · {projects.find(p => p.id === c.project_id)?.name || "Unfiled"}</Text>
                  </TouchableOpacity>
                  <View style={styles.historyActions}>
                    <TouchableOpacity onPress={() => setMoveChatId(moveChatId === c.id ? null : c.id)}><Text style={styles.historyAction}>{moveChatId === c.id ? "Close move" : "Move"}</Text></TouchableOpacity>
                    <TouchableOpacity onPress={() => { setRenameId(c.id); setRenameTitle(c.title); setHistoryError(""); }}><Text style={styles.historyAction}>Rename</Text></TouchableOpacity>
                    <TouchableOpacity onPress={() => organizeChat(c.id, !c.pinned)}><Text style={styles.historyAction}>{c.pinned ? "Unpin" : "Pin"}</Text></TouchableOpacity>
                    <TouchableOpacity onPress={() => confirmDeleteChat(c)}><Text style={styles.historyDelete}>Delete</Text></TouchableOpacity>
                  </View>
                  {renameId === c.id && <View style={styles.renameBox}>
                    <TextInput value={renameTitle} onChangeText={setRenameTitle} maxLength={60} placeholder="Chat title" placeholderTextColor="#9C9588" style={styles.renameInput} autoFocus />
                    <TouchableOpacity onPress={saveChatTitle} disabled={historyBusy}><Text style={styles.historyAction}>Save</Text></TouchableOpacity>
                    <TouchableOpacity onPress={() => { setRenameId(null); setRenameTitle(""); }}><Text style={styles.historyAction}>Cancel</Text></TouchableOpacity>
                  </View>}
                  {moveChatId === c.id && <View style={styles.moveBox}>
                    <Text style={styles.historyMeta}>Move to project</Text>
                    {projects.map(project => <TouchableOpacity key={project.id} onPress={() => { void moveChatToProject(c, project.id); setMoveChatId(null); }} style={styles.moveChoice}><Text style={styles.historyAction}>{project.id === c.project_id ? "✓ " : ""}{project.name}</Text></TouchableOpacity>)}
                    <TouchableOpacity onPress={() => { void moveChatToProject(c, null); setMoveChatId(null); }} style={styles.moveChoice}><Text style={styles.historyAction}>Remove from project (Unfiled)</Text></TouchableOpacity>
                    {projects.length === 0 && <Text style={styles.historyMeta}>Create a project in the Projects tab first.</Text>}
                  </View>}
                </View>
              ))}
              {!historyBusy && chats.length > 0 && !chats.some(c => c.title.toLowerCase().includes(historyQuery.trim().toLowerCase())) && <Text style={styles.historyEmpty}>No chats match your search.</Text>}
              {!historyBusy && chats.length === 0 && <Text style={styles.historyEmpty}>Your saved chats will appear here.</Text>}
            </ScrollView>
          </> : <>
            <View style={styles.projectCreate}>
              <TextInput value={projectName} onChangeText={setProjectName} maxLength={60} placeholder="New project name" placeholderTextColor="#9C9588" style={styles.projectInput} />
              <TouchableOpacity onPress={createProject} disabled={historyBusy || !projectName.trim()} style={styles.projectCreateButton}><Text style={styles.projectCreateText}>＋ Create</Text></TouchableOpacity>
            </View>
            {historyBusy && <ActivityIndicator color="#806B4D" />}
            {!!historyError && <Text style={styles.error}>{historyError}</Text>}
            <ScrollView style={styles.historyList} keyboardShouldPersistTaps="handled">
              {projects.map(project => <View key={project.id} style={styles.projectCard}>
                <View style={styles.projectTitleRow}>
                  <View style={styles.projectIcon}><Text style={styles.projectIconText}>▣</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.historyChatTitle}>{project.name}</Text>
                    <Text style={styles.historyMeta}>{chats.filter(c => c.project_id === project.id).length} chats</Text>
                  </View>
                  <TouchableOpacity onPress={() => { setProjectRenameId(project.id); setProjectRenameName(project.name); }}><Text style={styles.historyAction}>Rename</Text></TouchableOpacity>
                  <TouchableOpacity onPress={() => confirmDeleteProject(project)}><Text style={styles.historyDelete}>Delete</Text></TouchableOpacity>
                </View>
                {projectRenameId === project.id && <View style={styles.renameBox}>
                  <TextInput value={projectRenameName} onChangeText={setProjectRenameName} maxLength={60} placeholder="Project name" placeholderTextColor="#9C9588" style={styles.renameInput} autoFocus />
                  <TouchableOpacity onPress={saveProjectName} disabled={historyBusy}><Text style={styles.historyAction}>Save</Text></TouchableOpacity>
                  <TouchableOpacity onPress={() => setProjectRenameId(null)}><Text style={styles.historyAction}>Cancel</Text></TouchableOpacity>
                </View>}
                {chats.filter(c => c.project_id === project.id).map(c => <TouchableOpacity key={c.id} onPress={() => openChat(c.id)} style={styles.projectChatRow}><Text style={styles.projectChatText}>↳ {c.title}</Text></TouchableOpacity>)}
                {chats.filter(c => c.project_id === project.id).length === 0 && <Text style={styles.historyEmpty}>No chats in this project yet. Use Move on a chat to add it.</Text>}
              </View>)}
              {projects.length === 0 && <Text style={styles.historyEmpty}>Create a project to organize related chats.</Text>}
            </ScrollView>
          </>}
        </View>}
        {!historyOpen && !!historyError && <Text style={styles.error}>{historyError}</Text>}
        <View style={styles.welcome}><Text style={styles.welcomeTitle}>Good to have you here.</Text><Text style={styles.welcomeSub}>{profile?.name || profile?.email || "Your AIRA assistant"} · Ready when you are</Text></View>
        <FlatList ref={listRef} data={messages} keyExtractor={(_, i) => String(i)} contentContainerStyle={styles.messageList} onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })} renderItem={({ item, index }) => (
          <View style={[styles.bubble, item.role === "user" ? styles.userBubble : styles.aiBubble]}>
            <Text style={styles.bubbleLabel}>{item.role === "user" ? "YOU" : "AIRA"}</Text>
            {item.image && <Image source={{ uri: item.image }} style={{ width: 180, height: 140, borderRadius: 10, marginBottom: 8 }} resizeMode="contain" />}
            <Text style={styles.bubbleText}>{item.content}</Text>
            {item.role === "assistant" && !!item.content && <TouchableOpacity accessibilityRole="button" accessibilityLabel={speaking === index ? "Stop reading" : "Read reply aloud"} onPress={() => readReply(item.content, index)} style={{ marginTop: 8 }}>
              <Text style={styles.signOut}>{speaking === index ? "■ Stop" : "▷ Read aloud"}</Text>
            </TouchableOpacity>}
          </View>
        )} />
        {sending && <View style={styles.typing}><ActivityIndicator size="small" color="#806B4D" /><Text style={styles.typingText}>AIRA is thinking…</Text></View>}
        <View style={{ flexDirection: "row", gap: 16, paddingHorizontal: 20, paddingVertical: 8 }}>
          <TouchableOpacity disabled={sending} onPress={() => setModeOpen(!modeOpen)}><Text style={styles.signOut}>Mode: {aiMode} ▾</Text></TouchableOpacity>
          <TouchableOpacity disabled={sending} onPress={() => setSearchOn(!searchOn)}><Text style={styles.signOut}>Web search: {searchOn ? "ON" : "OFF"}</Text></TouchableOpacity>
        </View>
        {modeOpen && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14, paddingHorizontal: 20, paddingBottom: 12 }}>
          {MODES.map(m => <TouchableOpacity key={m} disabled={sending} onPress={() => { setAiMode(m); setModeOpen(false); }}><Text style={styles.signOut}>{m === aiMode ? "✓ " : ""}{m}</Text></TouchableOpacity>)}
        </View>}
        {attachment && <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 20, gap: 12 }}><Image source={{ uri: attachment }} style={{ width: 64, height: 64, borderRadius: 8 }} /><TouchableOpacity onPress={() => setAttachment(null)}><Text style={styles.signOut}>Remove photo</Text></TouchableOpacity></View>}
        <View style={{ paddingHorizontal: 20, paddingVertical: 5 }}>
          <TouchableOpacity accessibilityRole="button" onPress={() => setVoicePanel(!voicePanel)}>
            <Text style={styles.signOut}>Voice conversation {voiceMode ? "ON" : "OFF"} ▾</Text>
          </TouchableOpacity>
          {voicePanel && <View style={{ paddingVertical: 8, gap: 10 }}>
            <TouchableOpacity accessibilityRole="button" onPress={() => {
              cancelVoice(); stopSpeech();
              voiceModeRef.current = !voiceModeRef.current; setVoiceMode(voiceModeRef.current);
              setVoicePanel(false);
            }}><Text style={styles.signOut}>{voiceMode ? "Turn off voice conversation" : "Turn on voice conversation"}</Text></TouchableOpacity>
            <View style={{ flexDirection: "row", gap: 16 }}>
              {(["en-IN", "hi-IN"] as const).map(lang => <TouchableOpacity key={lang} disabled={listening || sending} onPress={() => setVoiceLanguage(lang)}>
                <Text style={styles.signOut}>{voiceLanguage === lang ? "✓ " : ""}{lang === "hi-IN" ? "Hindi" : "English (India)"}</Text>
              </TouchableOpacity>)}
            </View>
            <Text style={styles.typingText}>Tap Mic, speak, review the text and send. AIRA reads its reply aloud when enabled.</Text>
          </View>}
        </View>
        <View style={{ marginHorizontal: 16, marginBottom: 6, padding: 12, borderRadius: 18, backgroundColor: "#EAE1D2" }}>
          <TouchableOpacity accessibilityRole="button" onPress={() => {
            if (liveRef.current) { endLive(); return; }
            if (sending || picking || listening || draft.trim() || attachment) {
              setHistoryError("Clear the draft or finish the current action before starting live voice."); return;
            }
            stopSpeech(); liveRef.current = true; setLivePhase("listen"); setHistoryError("");
          }}>
            <Text style={styles.signOut}>{livePhase === "off" ? "◉ Start live voice" : "■ End live voice"}</Text>
          </TouchableOpacity>
          {livePhase !== "off" && <Animated.View style={{ alignSelf: "center", width: 44, height: 44, borderRadius: 22, backgroundColor: "#76664E", marginVertical: 10, transform: [{ scale: pulse }] }} />}
          {livePhase !== "off" && <Text accessibilityLiveRegion="polite" style={styles.typingText}>
            {livePhase === "thinking" ? "AIRA is thinking…" : speaking !== null ? "AIRA is speaking…" : listening ? "Listening… " + voicePreview : "Preparing microphone…"}
          </Text>}
        </View>
        {listening && <Text accessibilityLiveRegion="polite" style={styles.typingText}>Listening… {voicePreview}</Text>}
        <View style={styles.composer}>
          <TouchableOpacity onPress={choosePhoto} disabled={sending || picking} style={{ padding: 8 }}><Text style={styles.signOut}>{picking ? "…" : "＋"}</Text></TouchableOpacity>
          <TextInput value={draft} editable={!listening} onChangeText={setDraft} placeholder="Message AIRA…" placeholderTextColor="#999184" multiline style={styles.composerInput} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={listening ? "Stop voice input" : "Start voice input"} onPress={toggleVoice} disabled={sending || picking || livePhase !== "off"} style={{ padding: 8 }}><Text style={styles.signOut}>{listening ? "Stop" : "Mic"}</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.sendButton, ((!draft.trim() && !attachment) || sending || picking || listening) && styles.disabled]} onPress={() => { void sendMessage(); }} disabled={(!draft.trim() && !attachment) || sending || picking || listening}><Text style={styles.sendText}>↑</Text></TouchableOpacity>
        </View>
        <Text style={styles.disclaimer}>AIRA can make mistakes. Check important information.</Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:"#F7F2E8"}, authWrap:{flexGrow:1,justifyContent:"center",padding:26,paddingTop:54},
  brandMark:{width:54,height:54,borderRadius:18,backgroundColor:"#201D19",alignItems:"center",justifyContent:"center",alignSelf:"center",marginBottom:12},
  brandMarkText:{color:"#F7F2E8",fontSize:30,fontWeight:"700"},brand:{textAlign:"center",fontSize:28,fontWeight:"800",letterSpacing:5,color:"#24211C"},
  tagline:{textAlign:"center",fontSize:9,letterSpacing:2,color:"#8B806E",marginTop:4,marginBottom:48},
  heading:{fontSize:30,fontWeight:"700",color:"#28241E",letterSpacing:-1},subheading:{fontSize:14,lineHeight:21,color:"#777064",marginTop:9,marginBottom:24},
  card:{backgroundColor:"#FFFCF5",borderColor:"#E8E0D2",borderWidth:1,borderRadius:24,padding:20},
  label:{fontSize:10,fontWeight:"800",letterSpacing:1.2,color:"#716858",marginBottom:8,marginTop:8},
  input:{height:52,borderWidth:1,borderColor:"#E5DDCF",borderRadius:13,paddingHorizontal:14,color:"#28241E",fontSize:15,marginBottom:14,backgroundColor:"#FFFDF8"},
  primary:{height:52,borderRadius:14,backgroundColor:"#25211B",alignItems:"center",justifyContent:"center",marginTop:8},primaryText:{color:"#FFFDF8",fontSize:15,fontWeight:"700"},disabled:{opacity:.45},
  switchText:{textAlign:"center",color:"#6D5B3F",fontWeight:"600",marginTop:19,fontSize:13},error:{color:"#B42318",fontSize:13,lineHeight:19,marginBottom:8},
  footnote:{textAlign:"center",fontSize:11,color:"#938A7A",marginTop:25},
  chatRoot:{flex:1},header:{height:66,paddingHorizontal:18,borderBottomWidth:1,borderBottomColor:"#E8E0D2",flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  headerBrand:{flexDirection:"row",alignItems:"center",gap:10},smallMark:{width:36,height:36,borderRadius:12,backgroundColor:"#24211C",alignItems:"center",justifyContent:"center"},
  smallMarkText:{color:"#FFF9EC",fontSize:21,fontWeight:"800"},headerTitle:{fontSize:16,fontWeight:"800",letterSpacing:2,color:"#28241E"},headerSub:{fontSize:8,letterSpacing:1.3,color:"#8A806F",marginTop:2},
  signOut:{fontSize:13,fontWeight:"600",color:"#76664E"},welcome:{paddingHorizontal:20,paddingTop:20,paddingBottom:8},welcomeTitle:{fontSize:23,fontWeight:"700",color:"#29251F"},welcomeSub:{fontSize:12,color:"#888071",marginTop:5},
  messageList:{padding:16,paddingBottom:20,gap:12},bubble:{maxWidth:"88%",padding:15,borderRadius:18},userBubble:{alignSelf:"flex-end",backgroundColor:"#EAE1D2",borderBottomRightRadius:5},aiBubble:{alignSelf:"flex-start",backgroundColor:"#FFFCF5",borderWidth:1,borderColor:"#E9E1D4",borderBottomLeftRadius:5},
  bubbleLabel:{fontSize:9,fontWeight:"800",letterSpacing:1.4,color:"#8C795A",marginBottom:7},bubbleText:{fontSize:15,lineHeight:22,color:"#302B24"},
  typing:{flexDirection:"row",alignItems:"center",gap:8,paddingHorizontal:20,paddingBottom:8},typingText:{fontSize:12,color:"#827866"},
  composer:{marginHorizontal:12,marginBottom:6,padding:7,paddingLeft:15,borderWidth:1,borderColor:"#E1D8C9",borderRadius:20,backgroundColor:"#FFFCF6",flexDirection:"row",alignItems:"flex-end"},
  composerInput:{flex:1,maxHeight:120,minHeight:40,paddingTop:10,paddingBottom:8,color:"#2D2922",fontSize:15},sendButton:{width:40,height:40,borderRadius:14,backgroundColor:"#29251F",alignItems:"center",justifyContent:"center"},sendText:{color:"#FFF",fontSize:24,lineHeight:27},
  historyPanel:{maxHeight:390,padding:14,backgroundColor:"#FFFCF5",borderBottomWidth:1,borderBottomColor:"#E8E0D2"},
  historyTabs:{flexDirection:"row",gap:8,marginBottom:10},
  historyTab:{paddingVertical:7,paddingHorizontal:14,borderRadius:10,backgroundColor:"#F3EEE4"},
  historyTabActive:{backgroundColor:"#29251F"},
  historyTabText:{fontSize:12,fontWeight:"700",color:"#76664E"},
  historyTabTextActive:{color:"#FFF9EC"},
  moveBox:{marginTop:8,padding:10,borderRadius:10,backgroundColor:"#F5F0E7"},
  moveChoice:{paddingVertical:7,borderBottomWidth:1,borderBottomColor:"#E8E0D2"},
  projectCreate:{flexDirection:"row",gap:8,marginBottom:10},
  projectInput:{flex:1,height:42,borderWidth:1,borderColor:"#E5DDCF",borderRadius:11,paddingHorizontal:12,color:"#28241E",backgroundColor:"#FFFDF8"},
  projectCreateButton:{paddingHorizontal:13,borderRadius:11,backgroundColor:"#29251F",alignItems:"center",justifyContent:"center"},
  projectCreateText:{fontSize:12,fontWeight:"700",color:"#FFF9EC"},
  projectCard:{padding:12,marginBottom:9,borderWidth:1,borderColor:"#E9E1D4",borderRadius:14,backgroundColor:"#FFFDF8"},
  projectTitleRow:{flexDirection:"row",alignItems:"center",gap:9},
  projectIcon:{width:32,height:32,borderRadius:10,backgroundColor:"#EEE5D7",alignItems:"center",justifyContent:"center"},
  projectIconText:{fontSize:17,color:"#76664E"},
  projectChatRow:{paddingVertical:8,paddingLeft:6,borderTopWidth:1,borderTopColor:"#F0EADF",marginTop:7},
  projectChatText:{fontSize:12,color:"#51483A"},
  historyTop:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:10},
  historyHeading:{fontSize:16,fontWeight:"800",color:"#29251F"},
  historySearch:{height:42,borderWidth:1,borderColor:"#E5DDCF",borderRadius:12,paddingHorizontal:12,color:"#28241E",backgroundColor:"#FFFDF8",marginBottom:8},
  historyList:{maxHeight:245},
  historyItem:{paddingVertical:9,borderBottomWidth:1,borderBottomColor:"#EFE8DC"},
  historyOpen:{paddingVertical:2},
  historyChatTitle:{fontSize:14,fontWeight:"700",color:"#302B24"},
  historyMeta:{fontSize:10,color:"#938A7A",marginTop:3},
  historyActions:{flexDirection:"row",gap:18,marginTop:8},
  historyAction:{fontSize:11,fontWeight:"700",color:"#76664E"},
  historyDelete:{fontSize:11,fontWeight:"700",color:"#B42318"},
  renameBox:{flexDirection:"row",alignItems:"center",gap:12,marginTop:8},
  renameInput:{flex:1,height:38,borderWidth:1,borderColor:"#E5DDCF",borderRadius:9,paddingHorizontal:10,color:"#28241E",backgroundColor:"#FFFDF8"},
  historyEmpty:{fontSize:12,color:"#938A7A",paddingVertical:14,textAlign:"center"},
  disclaimer:{textAlign:"center",fontSize:10,color:"#A19888",paddingBottom:8,paddingTop:4}
});
