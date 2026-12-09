"""Publish a user's generated static website as an isolated Vercel project.

Only a single static index.html is accepted. No server-side code or deployment secrets
are ever supplied by the browser. Publishing is an explicit, authenticated action.
"""
import re
import secrets
import requests
from flask import jsonify, request

def register(A):
    @A.app.post("/api/builder/publish")
    def publish_generated_site():
        user = A.current_user()
        if not user:
            return jsonify(error="Please log in before publishing a website."), 401

        token = A.os.environ.get("VERCEL_TOKEN", "").strip()
        team_id = A.os.environ.get("VERCEL_TEAM_ID", "").strip()
        if not token:
            return jsonify(error="Live publishing is not connected yet. The AIRA owner must configure VERCEL_TOKEN on the server."), 503

        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify(error="Invalid publishing request."), 400
        html = data.get("html")
        title = data.get("title", "AIRA website")
        if not isinstance(html, str) or not html.strip():
            return jsonify(error="There is no website HTML to publish."), 400
        if len(html.encode("utf-8")) > 280_000:
            return jsonify(error="This website is too large for the first publishing version (280 KB maximum)."), 413
        if not re.search(r"<html[\s>]", html, re.I) or not re.search(r"</html\s*>", html, re.I):
            return jsonify(error="AIRA could not verify a complete HTML document. Generate a complete website first."), 400
        if A.too_many("site-publish:" + str(user[0]), 3, 3600):
            return jsonify(error="Publishing limit reached. Please try again later."), 429

        safe = re.sub(r"[^a-z0-9]+", "-", str(title).lower()).strip("-")[:24] or "website"
        project_name = "aira-" + safe + "-" + secrets.token_hex(3)
        headers = {"Authorization": "Bearer " + token, "Content-Type": "application/json"}
        base = "https://api.vercel.com"
        params = {"teamId": team_id} if team_id else {}

        try:
            project_response = requests.post(
                base + "/v11/projects", params=params, headers=headers,
                json={"name": project_name, "framework": None, "buildCommand": None,
                      "installCommand": None, "outputDirectory": None},
                timeout=20,
            )
            if project_response.status_code not in (200, 201):
                A.diag.log("error", "site_publish_project_failed", status=project_response.status_code)
                return jsonify(error="Vercel could not create a website project. Check the Vercel token permissions and account limits."), 502
            project = project_response.json()
            project_id = project.get("id")
            if not project_id:
                return jsonify(error="Vercel did not return a project ID."), 502

            deploy_response = requests.post(
                base + "/v13/deployments", params=params, headers=headers,
                json={
                    "name": project_name,
                    "project": project_id,
                    "target": "production",
                    "files": [{"file": "index.html", "data": html, "encoding": "utf-8"}],
                    "projectSettings": {"framework": None, "buildCommand": None,
                                        "installCommand": None, "outputDirectory": None},
                },
                timeout=25,
            )
            if deploy_response.status_code not in (200, 201):
                A.diag.log("error", "site_publish_deploy_failed", status=deploy_response.status_code)
                return jsonify(error="The website project was created, but Vercel could not start its deployment. Check Vercel project limits and deployment permissions."), 502
            deployment = deploy_response.json()
            url = deployment.get("url")
            if not url:
                return jsonify(error="Vercel accepted the deployment but did not return its URL."), 502
            return jsonify(
                ok=True,
                url="https://" + url.removeprefix("https://").removeprefix("http://"),
                state=deployment.get("readyState") or deployment.get("status") or "BUILDING",
                project=project_name,
                message="Deployment submitted. Vercel may need a short time to finish building."
            ), 202
        except requests.RequestException:
            return jsonify(error="Could not reach Vercel. Please try publishing again later."), 502
