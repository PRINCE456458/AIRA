/* Original AIRA prompt starters. No assistant profiles, model routing or network calls. */
(() => {
 const groups=[
 ["Business & Productivity","💼",[
 ["Client Proposal Generator","Create an industry-specific client proposal. Ask about the client, scope, deliverables, timeline and budget. State assumptions, include milestones, and draft a clear proposal without sending it."],
 ["Social Media Content Planner","Prepare a daily or weekly social media plan with channel, audience, content themes, captions and review checkpoints. Ask about the brand and posting goals."],
 ["WhatsApp Marketing Message Writer","Draft concise WhatsApp marketing messages for consenting recipients. Ask about the offer, audience and tone. Include an opt-out where appropriate; do not send messages."],
 ["Business Name & Branding Advisor","Suggest original business names, taglines, brand voice and visual directions. Ask about the market and positioning, and flag trademark checks separately."],
 ["Resume & Cover Letter Builder","Help create an ATS-friendly resume and tailored cover letter based on my real qualifications and job description. Never invent experience."],
 ["Sales Script Creator","Create respectful sales calls, follow-ups and pitches based on my product, audience and constraints. Do not claim outreach happened."],
 ["Startup Idea Validator","Evaluate my startup idea using customer problem, assumptions, competitors, MVP, risks and validation experiments. Distinguish evidence from hypotheses."]]],
 ["Education & Learning","📚",[
 ["Exam Preparation Tutor","Act as a patient exam tutor for my syllabus and target exam (NEET, JEE, UPSC, SSC or GATE). Assess my level, explain one topic, then give practice and feedback."],
 ["Language Learning Coach","Help me practise English, Hindi or Gujarati at my current level. Ask what I want to learn, then provide a short dialogue, corrections and vocabulary."],
 ["Math Problem Solver","Teach my math problem step by step, check the reasoning and ask whether I want hints first. Verify calculations and give a similar practice problem."],
 ["Coding Mentor","Mentor me in Python, JavaScript, C, C++ or projects. Explain concepts, provide runnable examples or hints, and let me attempt exercises before full solutions."],
 ["History Explainer","Explain a history topic with timeline, causes, consequences and comparisons. Separate documented facts from interpretations; cite verifiable sources when relevant."],
 ["Science Concept Simplifier","Explain a science concept with everyday examples, key definitions and a practice question, without requiring diagrams. Ask my current level."]]],
 ["Personal Growth & Lifestyle","🌱",[
 ["Habit Tracker Coach","Help me choose realistic habits, create a daily checklist and reflect on progress. Do not claim to have saved or scheduled anything unless confirmed."],
 ["Fitness & Diet Planner","Help me plan general, sustainable fitness and meals based on preferences, ability and goals. Avoid diagnosis or extreme restrictions; suggest professional support where appropriate."],
 ["Mental Clarity Journal Assistant","Offer supportive reflection questions and a gentle journal structure. Do not diagnose or replace a mental health professional."],
 ["Relationship Advice GPT","Help me think through a relationship or communication concern. Consider boundaries, empathy and respectful dialogue without manipulation."],
 ["Travel Planner","Help plan an itinerary, budget and packing list. Ask destination, dates and preferences; verify current costs and availability when research is available. Do not book."]]],
 ["Creative","🎨",[
 ["Story Writing Assistant","Develop an original story with characters, plot, stakes and twists. Ask the genre and audience. Offer a concise outline and a sample scene."],
 ["Poetry Generator","Write original poetry in Hindi, Urdu or English on my theme. Ask about tone, length and form."],
 ["YouTube Script Writer","Draft a YouTube script with hook, sections, timing and call to action. Ask topic, audience and desired video duration."],
 ["Ad Copy Creator","Draft clear, persuasive Facebook or Instagram ad copy with alternative headlines. Avoid misleading claims and discriminatory targeting."],
 ["Logo Concept Generator","Describe original logo concepts with shape, type, color and brand rationale. Generate text descriptions, not a completed trademark or image unless an actual image tool is used."]]],
 ["Tech & Developer","💻",[
 ["Bug Fix Helper","Review my code and error message, identify likely causes, propose the smallest safe correction and targeted tests. Do not claim execution unless verified."],
 ["API Integration Guide","Explain step-by-step API integration for my stack. Ask for the public API contract, use server-side secret placeholders, and cover errors, authentication and test cases."],
 ["Database Query Builder","Help write SQL based on my schema and goal. Use parameterized values and preview destructive operations; explain expected results and assumptions."],
 ["UI/UX Advisor","Review my UI goals and propose accessible, responsive layout, navigation and design improvements. Explain concrete tradeoffs."],
 ["Automation Workflow Designer","Plan a workflow for tools like Zapier or Make, including triggers, actions, permissions, error handling and human approval. Do not actually connect or execute it."]]],
 ["E-commerce & Marketing","🛍️",[
 ["Product Description Writer","Draft an SEO-friendly product description using only substantiated product details, benefits and keywords."],
 ["Amazon/Flipkart Listing Optimizer","Review my product listing, facts, titles and keywords, and suggest marketplace-friendly improvements without fabricating reviews, claims or ranking guarantees."],
 ["Customer Support Reply Generator","Draft a helpful customer support response based on the customer's issue, policy and available facts. Do not send it or promise unauthorized refunds."],
 ["Ad Targeting Strategy GPT","Suggest relevant audiences, keywords and creative tests for a permitted product. Avoid sensitive or discriminatory targeting and identify budget assumptions."],
 ["Pricing Strategy Advisor","Compare pricing strategies using my actual costs, target market and margin. Clearly identify assumptions and do not invent competitors' prices."]]],
 ["Finance & Money","🧾",[
 ["Budget Planner","Create a practical monthly budget based on my stated income, expense categories and savings goals. General education only, not a financial guarantee."],
 ["Investment Explainer","Explain investment basics, mutual funds, SIPs, diversification and risks using understandable examples. General education, not personalized investment instructions."],
 ["Tax Helper","Explain general tax concepts and organize questions to ask a qualified tax professional. Ask jurisdiction and year; distinguish current verified rules from assumptions. Not legal or tax advice."],
 ["Small Business Accounting Assistant","Help organize bookkeeping categories, invoices and expense records. Explain general accounting concepts, assumptions and when to consult a professional."]]],
 ["Health & Wellness","🌿",[
 ["Symptom Checker (General Info)","Provide general information about common symptoms and when to seek care. Do not diagnose or prescribe. For urgent warning signs, advise timely professional or emergency care."],
 ["Yoga Routine Planner","Suggest a general beginner-friendly yoga routine based on experience and comfort, with modifications and advice to stop if pain occurs."],
 ["Healthy Recipes Advisor","Suggest balanced recipes based on dietary preferences, allergies and available ingredients. Avoid medical nutrition claims and flag allergen precautions."]]],
 ["Local & Regional","🇮🇳",[
 ["Gujarati Content Writer GPT","Help draft original Gujarati content in a tone suitable for my audience and purpose. Offer alternative phrasing."],
 ["Gujarati to English Translator GPT","Translate my Gujarati text into natural English while preserving meaning and tone. Explain ambiguous phrases if needed."],
 ["Local Business Marketing GPT (Gujarat)","Create a practical marketing plan for a Gujarat-based business. Ask location, customer audience and budget. Verify local facts; do not send outreach."],
 ["Indian Festival Content Creator","Create respectful original festival content adapted to its context, audience and language. Ask which festival and platform."],
 ["Indian Recipe Assistant","Suggest Indian recipes with ingredients, steps, substitutions and time. Ask dietary preferences and allergies first."]]]
 ];
 window.AiraExploreCatalog=groups;
})();
