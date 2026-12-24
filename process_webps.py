import os
from pathlib import Path
from PIL import Image

# Directory setup
MASTERS_DIR = Path("./masters")
ASSETS_DIR = Path("./public/assets/s1")

# Ensure assets output directory exists
ASSETS_DIR.mkdir(parents=True, exist_ok=True)

def generate_webp_posters():
    png_files = list(MASTERS_DIR.glob("*.png"))
    
    if not png_files:
        print(f"⚠️  No PNG files found in '{MASTERS_DIR}'. Run process_masters.py first!")
        return

    print(f"🖼️  Generating WebP poster thumbnails for {len(png_files)} file(s)...")

    for png_path in png_files:
        webp_filename = f"{png_path.stem}.webp"
        webp_output_path = ASSETS_DIR / webp_filename

        with Image.open(png_path) as img:
            # Resize cleanly to 512x512 square for thumbnail fast-loading
            img_resized = img.resize((512, 512), Image.Resampling.LANCZOS)
            # Save as optimized WebP
            img_resized.save(webp_output_path, "WEBP", quality=85, optimize=True)

        size_kb = webp_output_path.stat().st_size / 1024
        print(f"   --> Generated: {webp_filename} ({size_kb:.1f} KB)")

    print(f"✅ WebP posters generated cleanly inside '{ASSETS_DIR}'.")

if __name__ == "__main__":
    generate_webp_posters()