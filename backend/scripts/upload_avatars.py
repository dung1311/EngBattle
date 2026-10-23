#!/usr/bin/env python3
"""
EngBattle - Avatar Extraction & Cloudinary Uploader
Extracts 24 individual animal avatars from `animal_avatars.svg` and uploads
them to Cloudinary as default user avatars.

Usage:
    # 1. Extract only (saves SVGs locally without uploading)
    python backend/scripts/upload_avatars.py --extract-only

    # 2. Upload using Cloudinary credentials in backend/.env
    python backend/scripts/upload_avatars.py

    # 3. Upload using CLI arguments
    python backend/scripts/upload_avatars.py \\
        --cloud-name <YOUR_CLOUD_NAME> \\
        --api-key <YOUR_API_KEY> \\
        --api-secret <YOUR_API_SECRET>
"""

import argparse
import json
import os
import re
import sys
from pathlib import Path

# Metadata for 24 avatars arranged in a 6x4 grid
AVATAR_METADATA = [
    # Row 0 (y=0)
    {"id": 1, "code": "penguin", "name": "Penguin", "name_vi": "Chim cánh cụt", "tag": "cute"},
    {"id": 2, "code": "fox", "name": "Fox", "name_vi": "Cáo", "tag": "clever"},
    {"id": 3, "code": "monkey", "name": "Monkey", "name_vi": "Khỉ", "tag": "agile"},
    {"id": 4, "code": "elephant", "name": "Elephant", "name_vi": "Voi", "tag": "strong"},
    {"id": 5, "code": "rabbit", "name": "Rabbit", "name_vi": "Thỏ", "tag": "swift"},
    {"id": 6, "code": "lion", "name": "Lion", "name_vi": "Sư tử", "tag": "brave"},
    # Row 1 (y=120)
    {"id": 7, "code": "deer", "name": "Deer", "name_vi": "Hươu", "tag": "gentle"},
    {"id": 8, "code": "bluebird", "name": "Bluebird", "name_vi": "Chim xanh", "tag": "cheerful"},
    {"id": 9, "code": "raccoon", "name": "Raccoon", "name_vi": "Gấu mèo", "tag": "smart"},
    {"id": 10, "code": "frog", "name": "Frog", "name_vi": "Ếch", "tag": "energetic"},
    {"id": 11, "code": "beaver", "name": "Beaver", "name_vi": "Hải ly", "tag": "hardworking"},
    {"id": 12, "code": "panther", "name": "Panther", "name_vi": "Báo đen", "tag": "stealth"},
    # Row 2 (y=240)
    {"id": 13, "code": "giraffe", "name": "Giraffe", "name_vi": "Hươu cao cổ", "tag": "visionary"},
    {"id": 14, "code": "parrot", "name": "Parrot", "name_vi": "Vẹt", "tag": "expressive"},
    {"id": 15, "code": "koala", "name": "Koala", "name_vi": "Gấu túi", "tag": "calm"},
    {"id": 16, "code": "dolphin", "name": "Dolphin", "name_vi": "Cá heo", "tag": "friendly"},
    {"id": 17, "code": "sloth", "name": "Sloth", "name_vi": "Con lười", "tag": "relaxed"},
    {"id": 18, "code": "panda", "name": "Panda", "name_vi": "Gấu trúc", "tag": "peaceful"},
    # Row 3 (y=360)
    {"id": 19, "code": "duck", "name": "Duck", "name_vi": "Vịt trời", "tag": "playful"},
    {"id": 20, "code": "squirrel", "name": "Squirrel", "name_vi": "Sóc", "tag": "quick"},
    {"id": 21, "code": "wolf", "name": "Wolf", "name_vi": "Sói xám", "tag": "leader"},
    {"id": 22, "code": "turtle", "name": "Turtle", "name_vi": "Rùa", "tag": "patient"},
    {"id": 23, "code": "tiger", "name": "Tiger", "name_vi": "Hổ", "tag": "fierce"},
    {"id": 24, "code": "toucan", "name": "Toucan", "name_vi": "Chim Toucan", "tag": "vibrant"},
]


def find_project_root() -> Path:
    """Finds the root directory of the EngBattle workspace."""
    curr = Path(__file__).resolve().parent
    for _ in range(5):
        if (curr / "animal_avatars.svg").exists() or (curr / "backend").exists() and (curr / "frontend").exists():
            return curr
        curr = curr.parent
    return Path.cwd()


def load_env_file(env_path: Path) -> dict:
    """Reads simple key=value pairs from a .env file."""
    env = {}
    if not env_path.exists():
        return env
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            # Remove inline comments if any
            v = v.split("#")[0].strip().strip('"').strip("'")
            env[k.strip()] = v
    return env


def extract_avatars_from_svg(svg_path: Path):
    """Parses animal_avatars.svg and extracts 24 standalone SVGs."""
    if not svg_path.exists():
        raise FileNotFoundError(f"SVG file not found at: {svg_path}")

    content = svg_path.read_text(encoding="utf-8")
    pattern = re.compile(r'<g transform="translate\((\d+),(\d+)\)">(.*?)</g>', re.DOTALL)
    matches = pattern.findall(content)

    if not matches:
        raise ValueError("Could not find any `<g transform=\"translate(x,y)\">` groups in SVG.")

    # Sort groups row-by-row: primary key y, secondary key x
    sorted_groups = sorted(matches, key=lambda m: (int(m[1]), int(m[0])))

    results = []
    for idx, (x_str, y_str, inner) in enumerate(sorted_groups):
        meta = AVATAR_METADATA[idx] if idx < len(AVATAR_METADATA) else {
            "id": idx + 1,
            "code": f"avatar_{idx+1:02d}",
            "name": f"Avatar {idx+1}",
            "name_vi": f"Linh vật {idx+1}",
            "tag": "custom"
        }

        # Extract pastel background color from the circle
        bg_match = re.search(r'fill="(#[A-Fa-f0-9]{6})"', inner)
        bg_color = bg_match.group(1) if bg_match else "#FFFFFF"

        # Construct clean standalone SVG (120x120 viewBox)
        inner_clean = inner.strip()
        standalone_svg = (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">\n'
            f'  {inner_clean}\n'
            f'</svg>\n'
        )

        results.append({
            "id": meta["id"],
            "code": meta["code"],
            "name": meta["name"],
            "name_vi": meta["name_vi"],
            "tag": meta["tag"],
            "bg_color": bg_color,
            "x": int(x_str),
            "y": int(y_str),
            "svg_content": standalone_svg,
            "filename": f"{meta['id']:02d}_{meta['code']}.svg"
        })

    return results


def save_local_svgs(avatars: list, output_dirs: list[Path]):
    """Saves extracted SVGs into local directories for offline/fallback use."""
    for out_dir in output_dirs:
        out_dir.mkdir(parents=True, exist_ok=True)
        for item in avatars:
            file_path = out_dir / item["filename"]
            file_path.write_text(item["svg_content"], encoding="utf-8")
            if "filepath" not in item:
                item["filepath"] = str(file_path)
        print(f" Saved {len(avatars)} SVGs to: {out_dir}")


def generate_typescript_constants(avatars: list, ts_output_path: Path):
    """Generates a TypeScript file for frontend avatar options."""
    ts_output_path.parent.mkdir(parents=True, exist_ok=True)

    items_ts = []
    for item in avatars:
        url = item.get("cloudinary_url") or f"/avatars/{item['filename']}"
        items_ts.append(
            f'  {{\n'
            f'    id: {item["id"]},\n'
            f'    code: "{item["code"]}",\n'
            f'    name: "{item["name"]}",\n'
            f'    nameVi: "{item["name_vi"]}",\n'
            f'    bgColor: "{item["bg_color"]}",\n'
            f'    url: "{url}",\n'
            f'  }}'
        )

    content = (
        "// Auto-generated by backend/scripts/upload_avatars.py\n"
        "// Do not edit manually.\n\n"
        "export interface DefaultAvatar {\n"
        "  id: number;\n"
        "  code: string;\n"
        "  name: string;\n"
        "  nameVi: string;\n"
        "  bgColor: string;\n"
        "  url: string;\n"
        "}\n\n"
        "export const DEFAULT_AVATARS: DefaultAvatar[] = [\n"
        + ",\n".join(items_ts)
        + "\n];\n"
    )

    ts_output_path.write_text(content, encoding="utf-8")
    print(f" Generated TypeScript constants: {ts_output_path}")


def upload_to_cloudinary(avatars: list, cloud_name: str, api_key: str, api_secret: str, folder: str):
    """Uploads each SVG to Cloudinary and attaches secure_url to items."""
    try:
        import cloudinary
        import cloudinary.uploader
    except ImportError:
        print("❌ 'cloudinary' package is required. Install via: pip install cloudinary")
        sys.exit(1)

    cloudinary.config(
        cloud_name=cloud_name,
        api_key=api_key,
        api_secret=api_secret,
        secure=True
    )

    print(f"\n🚀 Uploading {len(avatars)} avatars to Cloudinary (cloud: {cloud_name}, folder: {folder})...\n")

    for i, item in enumerate(avatars, 1):
        public_id = f"avatar_{item['id']:02d}_{item['code']}"
        print(f"[{i:02d}/{len(avatars):02d}] Uploading {item['name']} ({item['code']})... ", end="", flush=True)

        try:
            file_to_upload = item.get("filepath")
            if not file_to_upload or not Path(file_to_upload).exists():
                import io
                file_to_upload = io.BytesIO(item["svg_content"].encode("utf-8"))

            response = cloudinary.uploader.upload(
                file_to_upload,
                folder=folder,
                public_id=public_id,
                overwrite=True,
                resource_type="image",
                format="svg",
                tags=["engbattle", "avatar", "default", item["tag"]]
            )

            secure_url = response.get("secure_url")
            item["cloudinary_url"] = secure_url
            item["cloudinary_public_id"] = response.get("public_id")
            print(f"OK -> {secure_url}")
        except Exception as e:
            print(f"FAILED ❌: {e}")
            item["cloudinary_url"] = None

    print("\n Upload process completed!")


def main():
    parser = argparse.ArgumentParser(description="Extract & Upload EngBattle Default Avatars to Cloudinary")
    parser.add_argument("--file", "-f", type=str, help="Path to animal_avatars.svg")
    parser.add_argument("--cloud-name", "--cloud_name", dest="cloud_name", type=str, help="Cloudinary Cloud Name")
    parser.add_argument("--api-key", "--api_key", dest="api_key", type=str, help="Cloudinary API Key")
    parser.add_argument("--api-secret", "--api_secret", dest="api_secret", type=str, help="Cloudinary API Secret")
    parser.add_argument(
        "--folder",
        type=str,
        default=None,
        help="Target Cloudinary folder (default: Engbattle/default_avatars)"
    )
    parser.add_argument("--extract-only", action="store_true", help="Only extract SVGs locally without uploading to Cloudinary")
    parser.add_argument("--save-local", action="store_true", help="Also save standalone SVG files locally into extracted_avatars/")
    args = parser.parse_args()

    root = find_project_root()
    backend_dir = root / "backend"
    frontend_dir = root / "frontend"

    # Locate animal_avatars.svg
    svg_path = Path(args.file) if args.file else (root / "animal_avatars.svg")
    if not svg_path.exists():
        svg_path = backend_dir / "animal_avatars.svg"

    if not svg_path.exists():
        print(f"❌ Error: Could not locate animal_avatars.svg at {svg_path}")
        sys.exit(1)

    print("==================================================")
    print(" EngBattle - Avatar Extractor & Cloudinary Uploader")
    print("==================================================")
    print(f"Source SVG: {svg_path}")

    # 1. Parse and extract
    avatars = extract_avatars_from_svg(svg_path)
    print(f" Successfully parsed {len(avatars)} animal avatars from grid.")

    # 2. Optionally save locally if requested
    if args.save_local:
        local_dirs = [root / "extracted_avatars"]
        save_local_svgs(avatars, local_dirs)

    # 3. Read Cloudinary Credentials & Folder (CLI > Env vars > backend/.env)
    backend_env = load_env_file(backend_dir / ".env")
    cloud_name = str(args.cloud_name or os.environ.get("CLOUDINARY_CLOUD_NAME") or backend_env.get("CLOUDINARY_CLOUD_NAME"))
    api_key = str(args.api_key or os.environ.get("CLOUDINARY_API_KEY") or backend_env.get("CLOUDINARY_API_KEY"))
    api_secret = str(args.api_secret or os.environ.get("CLOUDINARY_API_SECRET") or backend_env.get("CLOUDINARY_API_SECRET"))

    # Folder resolution: strip leading 'Home/' or 'home/' if user copied Cloudinary UI breadcrumb
    raw_folder = args.folder or os.environ.get("CLOUDINARY_FOLDER") or backend_env.get("CLOUDINARY_FOLDER") or "Engbattle"
    folder = raw_folder.strip("/")
    if folder.startswith("Home/"):
        folder = folder[len("Home/"):].strip("/")
    elif folder.startswith("home/"):
        folder = folder[len("home/"):].strip("/")

    # If folder is the base folder (e.g. 'Engbattle'), upload avatars into subfolder 'default_avatars'
    if not folder.endswith("default_avatars"):
        folder = f"{folder}/default_avatars"

    has_credentials = bool(cloud_name and api_key and api_secret)

    if args.extract_only:
        print("\nℹ️  --extract-only flag specified. Skipping Cloudinary upload.")
    elif not has_credentials:
        print("\n⚠️  Cloudinary credentials not provided yet.")
        print("-------------------------------------------------------------------")
        print("Target folder on Cloudinary will be:", folder)
        print("Avatars are extracted and saved locally in:")
        print(f" - {root / 'extracted_avatars'}")
        print(f" - {frontend_dir / 'public' / 'avatars'}")
        print("\n👉 Once you have your Cloudinary credentials, you can run either:")
        print("   Option 1: Add them to `backend/.env`:")
        print("     CLOUDINARY_CLOUD_NAME=your_cloud_name")
        print("     CLOUDINARY_API_KEY=your_api_key")
        print("     CLOUDINARY_API_SECRET=your_api_secret")
        print("     CLOUDINARY_FOLDER=" + folder)
        print("     python backend/scripts/upload_avatars.py")
        print("\n   Option 2: Pass them directly via command line:")
        print("     python backend/scripts/upload_avatars.py \\")
        print("       --cloud-name <YOUR_CLOUD_NAME> \\")
        print("       --api-key <YOUR_API_KEY> \\")
        print("       --api-secret <YOUR_API_SECRET> \\")
        print(f"       --folder \"{folder}\"")
        print("-------------------------------------------------------------------")
    else:
        # Perform Cloudinary upload
        upload_to_cloudinary(
            avatars=avatars,
            cloud_name=cloud_name,
            api_key=api_key,
            api_secret=api_secret,
            folder=folder
        )

    # 4. Generate TypeScript constants for frontend
    ts_path = frontend_dir / "src" / "features" / "auth" / "constants" / "defaultAvatars.ts"
    generate_typescript_constants(avatars, ts_path)

    print("\n✨ Done! All avatars processed successfully.\n")


if __name__ == "__main__":
    main()
