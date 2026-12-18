import os
import json
import sys
import glob
import re

try:
    import pymupdf
except ImportError:
    import fitz as pymupdf


def pretty_title(name: str) -> str:
    name = os.path.splitext(os.path.basename(name))[0]
    name = re.sub(r"[-_]+", " ", name)
    name = re.sub(r"\s+", " ", name).strip()
    return name.title() if name else "Storybook"


def process_pdf(pdf_path: str) -> bool:
    if not os.path.exists(pdf_path):
        print(f"❌ Error: {pdf_path} not found.")
        return False

    title = pretty_title(pdf_path)
    out_dir = "book"

    os.makedirs(out_dir, exist_ok=True)

    # Clean old generated files
    for f in os.listdir(out_dir):
        if f.endswith(".jpg") or f == "manifest.json":
            os.remove(os.path.join(out_dir, f))

    try:
        doc = pymupdf.open(pdf_path)
    except Exception as e:
        print(f"❌ Failed to open PDF: {e}")
        return False

    page_count = doc.page_count
    print(f"Processing {title} ({page_count} pages)...")

    try:
        for i in range(page_count):
            page = doc.load_page(i)

            # 2x scale for sharper pages
            mat = pymupdf.Matrix(2, 2)
            pix = page.get_pixmap(matrix=mat, alpha=False)

            img_path = os.path.join(out_dir, f"{i + 1}.jpg")

            try:
                img_bytes = pix.tobytes("jpeg")
            except TypeError:
                img_bytes = pix.tobytes(output="jpeg")

            with open(img_path, "wb") as f:
                f.write(img_bytes)

        manifest = {
            "title": title,
            "pages": page_count
        }

        with open(os.path.join(out_dir, "manifest.json"), "w", encoding="utf-8") as f:
            json.dump(manifest, f, ensure_ascii=False)

        print(f"✅ Generated {page_count} pages in '{out_dir}/'")
        return True

    except Exception as e:
        print(f"❌ Failed to process {pdf_path}: {e}")
        return False

    finally:
        doc.close()


if __name__ == "__main__":
    if len(sys.argv) > 1:
        success = process_pdf(sys.argv[1])
        sys.exit(0 if success else 1)

    # Auto-detect first PDF in repo
    # Ignore generated folders and git folder
    pdfs = [
        p for p in glob.glob("**/*.pdf", recursive=True)
        if not p.startswith(("book/", "_site/", ".git/"))
    ]

    if not pdfs:
        print("❌ No PDF found in repository.")
        sys.exit(1)

    # Deterministic choice for a single-book repo
    pdfs.sort()
    selected_pdf = pdfs[0]

    print(f"Auto-detected PDF: {selected_pdf}")
    success = process_pdf(selected_pdf)
    sys.exit(0 if success else 1)
