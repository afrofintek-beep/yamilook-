import json, os, pathlib, sys

config = json.loads(os.environ["KOSOLOLA_FIREBASE_JSON"])
if config["project_info"]["project_id"] != "kosolola-android-staging":
    sys.exit("Wrong Firebase project")
client, = config["client"]
info = client["client_info"]
if info["android_client_info"]["package_name"] != "com.kosolola.app.preview":
    sys.exit("Wrong preview package")
if info["mobilesdk_app_id"] != "1:660705452373:android:bf2cadfc7779e4fa004fdc":
    sys.exit("Wrong Android app")
if not client["api_key"][0]["current_key"]:
    sys.exit("Missing Firebase client configuration")
target = pathlib.Path("app/src/debug/google-services.json")
target.parent.mkdir(parents=True, exist_ok=True)
with target.open("x") as stream:
    json.dump(config, stream)
