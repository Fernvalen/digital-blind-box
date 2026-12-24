import os
import shutil
from pathlib import Path
from rembg import remove
from PIL import Image

# Directory setup
RAW_DIR = Path("./raw")
MASTERS_DIR = Path("./masters")
PROCESSED_DIR = Path("./processed")

# Ensure all working directories exist
RAW_DIR.mkdir(exist_ok=True)
MASTERS_DIR.mkdir(exist_ok=True)
PROCESSED_DIR.mkdir(exist_ok=True)

def process_and_archive_masters():
    valid_extensions = ('.jpg', '.jpeg', '.webp', '.png')
    raw_files = [f for f in RAW_DIR.iterdir() if f.suffix.lower() in valid_extensions]
    
    if not raw_files:
        print(f"⚠️  No images found in '{RAW_DIR}'. Place raw downloads there to process!")
        return

    print(f"🔄 Processing {len(raw_files)} image(s)...")

    for file_path in raw_files:
        output_png_path = MASTERS_DIR / f"{file_path.stem}.png"
        archived_jpg_path = PROCESSED_DIR / file_path.name

        print(f"   --> Extracting transparent PNG: {file_path.name} -> {output_png_path.name}")
        
        # 1. Run AI background removal
        with open(file_path, 'rb') as input_file:
            input_data = input_file.read()
            output_data = remove(input_data)
            
        # 2. Save clean Master PNG to ./masters/
        with open(output_png_path, 'wb') as output_file:
            output_file.write(output_data)

        # 3. Move the raw file to ./processed/
        shutil.move(str(file_path), str(archived_jpg_path))
        print(f"   --> Moved raw file to: '{PROCESSED_DIR / file_path.name}'")

    print(f"\n✅ Step 1 Complete!")
    print(f"   • Master PNGs: Saved to '{MASTERS_DIR}'")
    print(f"   • Raw files:   Moved to '{PROCESSED_DIR}'")

if __name__ == "__main__":
    process_and_archive_masters()