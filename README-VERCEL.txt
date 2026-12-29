PUT AIRA ON VERCEL (free) - everyone just opens your link, no Python or Ollama

NEVER upload the file ".env" anywhere. NEVER paste your keys in chat.

=========== STEP 0 - the files must be in the RIGHT PLACE (most common mistake) ===========
On your GitHub repository's main page you must see these RIGHT AWAY (not inside another folder):

    app.py
    dbx.py
    requirements.txt
    pages        (folder)
    public       (folder)
    README-VERCEL.txt ...

If you only see ONE folder called "aira-web" and have to click into it to find app.py, it is wrong:
Vercel will show 404 NOT_FOUND. Fix: upload the files from INSIDE that folder.
Check inside "public" there is a folder "static" with style.css, app.js, logo.svg and PNG images.

DEVELOPMENT BRANCH

See docs/custom-api.md for configuration and verification. The preview uses temporary SQLite and
leaves AI offline. Do not enter real data in a preview. Keep production settings separate.
Do not point this branch at the live database, promote a deployment, or publish a site
without owner approval. Preserve the current production deployment for rollback.
