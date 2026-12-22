# AIRA Android app

This is a separate Expo / React Native Android client. It is not a WebView wrapper and does not replace the AIRA website.

## Current foundation
- Native login and account creation screens using the existing AIRA API.
- Native chat screen calling the existing `/api/chat` endpoint.
- Session bearer token stored with Android/iOS secure storage.
- Existing server-side AIRA account, model routing, and chat response pipeline are reused.
- Native chat history list, new chat, load and save via the existing account API.
- Native mode selector and web-search toggle.
- Gallery/camera photo selection, JPEG resizing and vision requests.
- Google sign-in using the system browser and a short-lived code exchange.
- Read aloud and stop controls for assistant replies using device speech.
- Website and PWA remain separate and unchanged.

## Run locally
1. Install Node.js 20 or newer.
2. From this folder run `npm install`.
3. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_AIRA_API_URL` to the deployed AIRA API origin.
4. Run `npm run android` (Android Studio / emulator required) or `npx expo start` and open with Expo Go.

## Backend compatibility
The matching AIRA backend branch supports native bearer sessions:
- Native auth requests send `X-AIRA-Client: native`.
- Successful login/signup responses include `session_token` only for that native client.
- The app stores the token using `expo-secure-store` and sends it as `Authorization: Bearer ...`.
- Browser sessions continue to use the existing HttpOnly cookie and do not receive the raw token in JSON.

## Current limitations
This is the first native foundation, not feature parity yet. Phone OTP, advanced saved-chat management, voice input, and the rest of AIRA's workspace modules need native screens and dedicated testing in later phases. Photo attachments are sent for the current request only; saved history currently stores text, not photo data. Vision requires a configured server vision model. Native build and device testing are still pending. Do not point the app at production until the backend branch has been reviewed and deployed.
