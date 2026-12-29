AIRA WEBSITE - how to use (simple steps)
(Putting it on Vercel? Read README-VERCEL.txt instead of Step 3.)

STEP 1 - Test on your laptop (see docs/custom-api.md for isolated testing)
  1. Make a new folder "aira-web" and put all these files in it (keep the "static" folder as it is).
  2. Copy ".env.example" to ".env"  (if Windows hides it, turn on "File name extensions" in File Explorer).
  3. Open a terminal in that folder and run:
        pip install -r requirements.txt
        python app.py
  4. Open http://127.0.0.1:5000/chat. AI is offline by default.

STEP 2 - Configure your private API
  Follow docs/custom-api.md for contract registration, tests and backup procedures.
  Verify an isolated development database before considering production use.

STEP 3 - Put it online
  Use a Python host (Render, Railway, PythonAnywhere, etc.). Upload the files WITHOUT .env.
  Add the same settings in the host's "Environment variables" page, plus TRUST_PROXY=1.
  Start command:   gunicorn app:app --workers 1 --threads 8
  Feedback is saved in a small database file, so choose a plan with a persistent disk (or the data will be lost on restart).
  Set ADMIN_PASSWORD (long and unique) and read feedback at  https://YOUR-SITE/admin  (any username, that password).

STEP 4 - Instagram
  Instagram profile > Edit profile > Links > Add external link > paste your website address.

FEATURES (some require server configuration)
  - Login/Sign up + saved chats: the menu button (top left) shows saved chats. Logged-in people get their own daily limit (USER_PER_DAY).
    Nobody can reset a forgotten password by email. You can set a new one yourself:  python app.py setpassword their@email.com
  - Modes: Aira, Study helper, Coder, Friend, Website builder (dropdown above the message box).
  - Search web: appears only if the extra library is installed:  pip install ddgs  (then Aira searches DuckDuckGo and shows source links).
  - Photo: appears only when AIRA_API_VISION=1 and the selected API supports images.
  - Website builder: choose the mode, describe a site, then press Preview or Download under the code.
  - Keep ADMIN_PASSWORD set; /admin also shows how many accounts exist.

Notes
  - Signed-in chats can also be stored on the server. Treat database exports as private.
  - Never upload .env or share your API key.
  - privacy.html mentions you as the owner; edit the name if you want.
  - WHATSAPP_NUMBER is empty on purpose, add it only if you want your number public.
