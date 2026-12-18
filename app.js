document.addEventListener('DOMContentLoaded', async () => {
  const loader = document.getElementById('loader');
  const rTitle = document.getElementById('r-title');
  const flipbookEl = document.getElementById('flipbook');
  const bookWrap = document.querySelector('.book-wrap');
  const dPages = document.getElementById('d-pages');
  const dFill = document.getElementById('d-fill');
  const dTrack = document.getElementById('d-track');
  const dPrev = document.getElementById('d-prev');
  const dNext = document.getElementById('d-next');
  const edgeL = document.getElementById('edge-l');
  const edgeR = document.getElementById('edge-r');
  const zoomBtn = document.getElementById('r-zoom');
  const fsBtn = document.getElementById('r-fs');

  // Zoom elements
  const zoomOverlay = document.getElementById('zoom-overlay');
  const zoomImg = document.getElementById('zoom-img');
  const zoomTitle = document.getElementById('zoom-title');
  const zoomIn = document.getElementById('zoom-in');
  const zoomOut = document.getElementById('zoom-out');
  const zoomClose = document.getElementById('zoom-close');
  const zoomPercent = document.getElementById('zoom-percent');
  const zoomStage = document.getElementById('zoom-stage');

  let manifest;
  let pageFlip;
  let currentPage = 0;
  let totalPages = 0;
  
  // Base dimensions for the book (Standard A4 ratio)
  const baseWidth = 1000;
  const baseHeight = 1414; 

  // ZOOM STATE
  let zoomScale = 1;
  let zoomX = 0;
  let zoomY = 0;
  let isDragging = false;
  let startX, startY;

  try {
    const res = await fetch('book/manifest.json');
    manifest = await res.json();
  } catch (e) {
    loader.querySelector('.loader-txt').textContent = "Error loading manifest. Run 'python generate.py <pdf>' first!";
    return;
  }

  totalPages = manifest.pages;
  rTitle.textContent = manifest.title;
  document.title = manifest.title;

  // 1. Build Pages
  const fragment = document.createDocumentFragment();
  for (let i = 1; i <= totalPages; i++) {
    const page = document.createElement('div');
    page.className = 'page';
    if (i === 1) page.setAttribute('data-density', 'hard'); // Hard cover
    
    const img = document.createElement('img');
    img.src = `book/${i}.jpg`;
    img.alt = `Page ${i}`;
    page.appendChild(img);
    fragment.appendChild(page);
  }
  flipbookEl.appendChild(fragment);

  // 2. Initialize PageFlip
  pageFlip = new St.PageFlip(flipbookEl, {
    width: baseWidth,
    height: baseHeight,
    size: "fixed",
    minWidth: 300,
    maxWidth: 2000,
    minHeight: 400,
    maxHeight: 3000,
    showCover: true,
    maxShadowOpacity: 0.5,
    mobileScrollSupport: false,
    drawShadow: true,
    flippingTime: 800,
    usePortrait: true, // Auto-switches to single page on narrow containers
    startPage: 0,
  });
  
  pageFlip.loadFromHTML(flipbookEl.querySelectorAll('.page'));
  
  pageFlip.on('flip', (e) => {
    currentPage = e.data;
    updateUI();
  });

  // 3. Responsive Scaling via CSS Transform
  // Instead of destroying/recreating PageFlip on resize, we just scale the DOM wrapper.
  function fitBookToScreen() {
    const stage = document.getElementById('r-stage');
    if (!stage) return;
    const stageRect = stage.getBoundingClientRect();
    
    const maxW = stageRect.width * 0.95;
    const maxH = stageRect.height * 0.90;
    
    // Determine if we are currently viewing a single page (portrait) or spread (landscape)
    const isPortrait = pageFlip.getOrientation() === 'portrait';
    const bookW = isPortrait ? baseWidth : baseWidth * 2;
    const bookH = baseHeight;
    
    const scaleX = maxW / bookW;
    const scaleY = maxH / bookH;
    const scale = Math.min(scaleX, scaleY);
    
    flipbookEl.style.transform = `scale(${scale})`;
    flipbookEl.style.transformOrigin = 'top left';
    
    // Set fixed layout dimensions for the wrapper so centering works perfectly
    bookWrap.style.width = `${bookW * scale}px`;
    bookWrap.style.height = `${bookH * scale}px`;
  }

  setTimeout(fitBookToScreen, 100);
  window.addEventListener('resize', fitBookToScreen);

  // 4. Hide Loader
  setTimeout(() => {
    loader.classList.add('hidden');
  }, 600);

  // UI Updates
  function updateUI() {
    const displayPage = currentPage + 1;
    dPages.textContent = `Page ${displayPage} / ${totalPages}`;
    
    const progress = (currentPage / Math.max(1, totalPages - 1)) * 100;
    dFill.style.width = `${progress}%`;

    dPrev.disabled = currentPage <= 0;
    dNext.disabled = currentPage >= totalPages - 1;
  }

  // Navigation Controls
  dPrev.addEventListener('click', () => pageFlip.flipPrev());
  dNext.addEventListener('click', () => pageFlip.flipNext());
  edgeL.addEventListener('click', () => pageFlip.flipPrev());
  edgeR.addEventListener('click', () => pageFlip.flipNext());

  dTrack.addEventListener('click', (e) => {
    const rect = dTrack.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percent = clickX / rect.width;
    const targetPage = Math.round(percent * (totalPages - 1));
    pageFlip.flip(targetPage);
  });

  // Fullscreen Control
  fsBtn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
  });

  // 5. ZOOM LOGIC
  function openZoom() {
    // Fetches the current active page index and loads its high-res image
    const pageIndex = pageFlip.getCurrentPageIndex();
    const imgUrl = `book/${pageIndex + 1}.jpg`;
    
    zoomImg.src = imgUrl;
    zoomTitle.textContent = `Page ${pageIndex + 1}`;
    
    resetZoom();
    zoomOverlay.classList.add('active');
  }

  function closeZoom() {
    zoomOverlay.classList.remove('active');
  }

  function resetZoom() {
    zoomScale = 1;
    zoomX = 0;
    zoomY = 0;
    applyZoom();
  }

  function applyZoom() {
    zoomImg.style.transform = `translate(${zoomX}px, ${zoomY}px) scale(${zoomScale})`;
    zoomPercent.textContent = `${Math.round(zoomScale * 100)}%`;
  }

  zoomBtn.addEventListener('click', openZoom);
  zoomClose.addEventListener('click', closeZoom);

  zoomIn.addEventListener('click', () => {
    zoomScale = Math.min(zoomScale + 0.25, 4);
    applyZoom();
  });

  zoomOut.addEventListener('click', () => {
    zoomScale = Math.max(zoomScale - 0.25, 1);
    if (zoomScale === 1) { zoomX = 0; zoomY = 0; }
    applyZoom();
  });

  // Pan & Drag Logic for Zoom
  zoomStage.addEventListener('pointerdown', (e) => {
    if (zoomScale > 1) {
      isDragging = true;
      startX = e.clientX - zoomX;
      startY = e.clientY - zoomY;
      zoomStage.setPointerCapture(e.pointerId);
    }
  });

  zoomStage.addEventListener('pointermove', (e) => {
    if (isDragging) {
      zoomX = e.clientX - startX;
      zoomY = e.clientY - startY;
      applyZoom();
    }
  });

  zoomStage.addEventListener('pointerup', () => { isDragging = false; });
  zoomStage.addEventListener('pointercancel', () => { isDragging = false; });

  // Mouse Wheel Zoom
  zoomStage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    zoomScale = Math.max(1, Math.min(4, zoomScale + delta));
    if (zoomScale === 1) { zoomX = 0; zoomY = 0; }
    applyZoom();
  }, { passive: false });

  updateUI();
});
