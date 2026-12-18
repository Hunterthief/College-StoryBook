import os
import json
import sys

try:
    import pymupdf
except ImportError:
    import fitz as pymupdf

def process_pdf(pdf_path):
    if not os.path.exists(pdf_path):
        print(f"❌ Error: {pdf_path} not found.")
        return

    pdf_name = os.path.splitext(os.path.basename(pdf_path))[0]
    out_dir = "book"
    
    os.makedirs(out_dir, exist_ok=True)
    
    # Clean old images to prevent leftovers from previous runs
    for f in os.listdir(out_dir):
        if f.endswith(".jpg") or f == "manifest.json":
            os.remove(os.path.join(out_dir, f))

    doc = pymupdf.open(pdf_path)
    page_count = doc.page_count
    print(f"Processing {pdf_name} ({page_count} pages)...")
    
    for i in range(page_count):
        page = doc.load_page(i)
        # 2x scale for crisp text/images
        mat = pymupdf.Matrix(2, 2) 
        pix = page.get_pixmap(matrix=mat, alpha=False)
        
        img_path = os.path.join(out_dir, f"{i+1}.jpg")
        
        # Compatibility fallback for different pymupdf versions
        try:
            img_bytes = pix.tobytes("jpeg")
        except TypeError:
            img_bytes = pix.tobytes(output="jpeg")
            
        with open(img_path, "wb") as f:
            f.write(img_bytes)
            
    doc.close()
    
    manifest = {"title": pdf_name, "pages": page_count}
    with open(os.path.join(out_dir, "manifest.json"), "w") as f:
        json.dump(manifest, f)
        
    print(f"✅ Generated {page_count} pages in '{out_dir}/'")

if __name__ == "__main__":
    if len(sys.argv) > 1:
        process_pdf(sys.argv[1])
    else:
        print("Usage: python generate.py <path_to_pdf>")
