const video = document.querySelector('video');
const statusEl = document.querySelector('#status');
const secret = document.querySelector('#secret');
const registerBtn = document.querySelector('#registerBtn');
const loginBtn = document.querySelector('#loginBtn');
const lockBtn = document.querySelector('#lockBtn');
const resetBtn = document.querySelector('#resetBtn');

const STORAGE_KEY = 'faceid.descriptor';
const MATCH_THRESHOLD = 0.5;   // أقل = أكثر صرامة (0.6 هو الافتراضي وأقل أماناً)
const SAMPLES = 3;             // عدد اللقطات وقت التسجيل
const MODEL_URLS = [
    './models',
    'https://justadudewhohacks.github.io/face-api.js/models'
];

let myface = loadSavedFace();
let busy = false;

function loadSavedFace() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? new Float32Array(JSON.parse(raw)) : null;
    } catch {
        return null;
    }
}

function saveFace(descriptor) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(descriptor)));
    } catch (err) {
        console.warn('تعذر حفظ البصمة', err);
    }
}

function setBusy(value) {
    busy = value;
    registerBtn.disabled = value;
    loginBtn.disabled = value;
}

function refreshUI() {
    resetBtn.classList.toggle('hide', !myface);
}

async function loadFromAnyUrl(url) {
    await faceapi.nets.tinyFaceDetector.loadFromUri(url);
    await faceapi.nets.faceLandmark68Net.loadFromUri(url);
    await faceapi.nets.faceRecognitionNet.loadFromUri(url);
}

async function loadModel() {
    let lastError;
    for (const url of MODEL_URLS) {
        try {
            await loadFromAnyUrl(url);
            return;
        } catch (err) {
            lastError = err;
            console.warn('فشل تحميل الموديلات من', url, err);
        }
    }
    throw lastError;
}

async function startCam() {
    if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('الكاميرا تحتاج https أو localhost');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
        audio: false
    });
    video.srcObject = stream;
    await new Promise((resolve) => {
        if (video.readyState >= 2) resolve();
        else video.addEventListener('loadeddata', resolve, { once: true });
    });
    await video.play();
}

async function detectFace() {
    return faceapi
        .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions())
        .withFaceLandmarks()
        .withFaceDescriptor();
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function init() {
    try {
        await loadModel();
        await startCam();
        statusEl.textContent = myface ? 'جاهز - سجّل دخولك بوجهك' : 'جاهز - سجّل وجهك أولاً';
        setBusy(false);
        refreshUI();
    } catch (err) {
        console.error(err);
        statusEl.textContent = err.name === 'NotAllowedError'
            ? 'لازم تسمح باستخدام الكاميرا'
            : 'حصل خطأ في تحميل الموديلات أو الكاميرا';
    }
}

registerBtn.addEventListener('click', async () => {
    if (busy) return;
    setBusy(true);
    try {
        const descriptors = [];
        for (let i = 0; i < SAMPLES; i++) {
            statusEl.textContent = `بيفحص... (${i + 1}/${SAMPLES})`;
            const det = await detectFace();
            if (!det) {
                statusEl.textContent = 'مفيش وش ظاهر';
                return;
            }
            descriptors.push(det.descriptor);
            await wait(350);
        }
        // متوسط اللقطات لبصمة أدق
        const avg = new Float32Array(descriptors[0].length);
        for (const d of descriptors) d.forEach((v, i) => (avg[i] += v / SAMPLES));
        myface = avg;
        saveFace(myface);
        refreshUI();
        statusEl.textContent = 'بصمة وشك محفوظة! تم التسجيل';
    } catch (err) {
        console.error(err);
        statusEl.textContent = 'حصل خطأ أثناء التسجيل';
    } finally {
        setBusy(false);
    }
});

loginBtn.addEventListener('click', async () => {
    if (busy) return;
    if (!myface) {
        statusEl.textContent = 'سجل وجهك الأول';
        return;
    }
    setBusy(true);
    try {
        statusEl.textContent = 'بيفحص...';
        const det = await detectFace();
        if (!det) {
            statusEl.textContent = 'مفيش وش ظاهر';
            return;
        }
        const distance = faceapi.euclideanDistance(det.descriptor, myface);
        if (distance < MATCH_THRESHOLD) {
            statusEl.textContent = 'تم الدخول';
            secret.classList.remove('hide');
            lockBtn.classList.remove('hide');
        } else {
            statusEl.textContent = 'مش أنت';
        }
    } catch (err) {
        console.error(err);
        statusEl.textContent = 'حصل خطأ أثناء الفحص';
    } finally {
        setBusy(false);
    }
});

lockBtn.addEventListener('click', () => {
    secret.classList.add('hide');
    lockBtn.classList.add('hide');
    statusEl.textContent = 'جاهز';
});

resetBtn.addEventListener('click', () => {
    myface = null;
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    secret.classList.add('hide');
    lockBtn.classList.add('hide');
    refreshUI();
    statusEl.textContent = 'تم مسح البصمة - سجّل وجهك من جديد';
});

init();
