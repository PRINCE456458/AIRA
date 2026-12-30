"""Publish a saved static website workspace as a separate Vercel project.

The browser can only select an owned, validated workspace. Vercel credentials stay server-side.
Only static text assets are accepted; this endpoint never runs user-supplied shell commands.
"""
import json
import re
import secrets
import requests
from flask import jsonify, request
import site_workspace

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
        workspace_id = data.get("workspace_id")
        if not isinstance(workspace_id, str) or not site_workspace.ID_RE.fullmatch(workspace_id):
            return jsonify(error="Save the website workspace before publishing."), 400
        with A.db() as conn:
            row = conn.execute("SELECT title,files FROM site_workspaces WHERE id=? AND user_id=?",
                               (workspace_id, user[0])).fetchone()
        if not row:
            return jsonify(error="Website workspace not found."), 404
        try:
            raw_files = json.loads(row[1])
        except (ValueError, TypeError):
            return jsonify(error="The saved website files could not be read."), 500
        files, error = site_workspace._clean_files(raw_files)
        if error:
            return jsonify(error=error), 400
        checks = site_workspace._checks(files)
        if not checks["ok"]:
            return jsonify(error="Project checks found errors. Fix them before publishing.", checks=checks), 400
        binding=A.shield.digest(json.dumps([A.shield.token(),workspace_id,*row],ensure_ascii=False))
        with A.db() as c:
            if data.get("review") is True:
                return jsonify(approval=A.shield.issue(c,user[0],"publish",binding),count=len(files),title=row[0])
            if not A.shield.consume(c,user[0],"publish",binding,data.get("approval")):
                return jsonify(error="Review and approve the current files first."),403
        if A.too_many("site-publish:" + str(user[0]), 3, 3600):
            return jsonify(error="Publishing limit reached. Please try again later."), 429

        safe = re.sub(r"[^a-z0-9]+", "-", str(row[0]).lower()).strip("-")[:24] or "website"
        project_name = "aira-" + safe + "-" + secrets.token_hex(3)
        headers = {"Authorization": "Bearer " + token, "Content-Type": "application/json"}
        base = "https://api.vercel.com"
        params = {"teamId": team_id} if team_id else {}
        deployment_files = [{"file": item["path"], "data": item["content"], "encoding": "utf-8"} for item in files]
        try:
            project_response = requests.post(
                base + "/v11/projects", params=params, headers=headers,
                json={"name": project_name, "framework": None, "buildCommand": None,
                      "installCommand": None, "outputDirectory": None},
                timeout=20, allow_redirects=False,
            )
            if project_response.status_code not in (200, 201):
                A.diag.log("error", "site_publish_project_failed", status=project_response.status_code)
                return jsonify(error="Vercel could not create a website project. Check the token permissions and account limits."), 502
            project_id = project_response.json().get("id")
            if not project_id:
                return jsonify(error="Vercel did not return a project ID."), 502
            deploy_response = requests.post(
                base + "/v13/deployments", params=params, headers=headers,
                json={
                    "name": project_name, "project": project_id, "target": "production",
                    "files": deployment_files,
                    "projectSettings": {"framework": None, "buildCommand": None,
                                        "installCommand": None, "outputDirectory": None},
                },
                timeout=35, allow_redirects=False,
            )
            if deploy_response.status_code not in (200, 201):
                A.diag.log("error", "site_publish_deploy_failed", status=deploy_response.status_code)
                return jsonify(error="Vercel created the project but could not start its deployment. Check project limits and deployment permissions."), 502
            deployment = deploy_response.json()
            url = deployment.get("url")
            if not url:
                return jsonify(error="Vercel accepted the deployment but did not return its URL."), 502
            return jsonify(ok=True, url="https://" + url.removeprefix("https://").removeprefix("http://"),
                            state=deployment.get("readyState") or deployment.get("status") or "BUILDING",
                            project=project_name, files=len(files),
                            message="Deployment submitted. Vercel may need a short time to finish building."), 202
        except requests.RequestException:
            return jsonify(error="Could not reach Vercel. Please try publishing again later."), 502
