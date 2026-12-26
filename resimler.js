// NKH Tech — надворешни слики -> Cloudinary
// Cloudinary сам ја презема сликата од линкот; ништо не минува преку вашиот сајт.
(function () {
    const MARK = '/' + CLOUDINARY_CLOUD_NAME + '/';
    let running = false, stop = false;

    const isExternal = u => /^https?:\/\//i.test(u) &&
        !(u.includes('res.cloudinary.com') && u.includes(MARK));

    // Помала и побрза верзија за сајтот (макс. 1200px, автоматски формат и квалитет)
    const optimized = u => u.replace('/image/upload/', '/image/upload/c_limit,w_1200,q_auto,f_auto/');

    async function copyToCloudinary(url) {
        const fd = new FormData();
        fd.append('file', url);
        fd.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
        const res = await fetch('https://api.cloudinary.com/v1_1/' + CLOUDINARY_CLOUD_NAME + '/image/upload', { method: 'POST', body: fd });
        const data = await res.json();
        if (!data.secure_url) throw new Error(data.error ? data.error.message : 'Upload failed');
        return optimized(data.secure_url);
    }

    function downloadFile(name, text) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
        a.download = name;
        a.click();
        URL.revokeObjectURL(a.href);
    }

    const section = document.createElement('div');
    section.className = 'admin-section';
    section.innerHTML =
        '<h3>☁️ Префрли ги надворешните слики во Cloudinary</h3>' +
        '<p style="color:#666; margin-bottom:1rem; font-size:0.9rem;">💡 Ги користи филтрите погоре (без филтер = сите производи). Веќе префрлените слики се прескокнуваат.</p>' +
        '<div style="display:flex; gap:0.8rem; flex-wrap:wrap;">' +
            '<button type="button" class="btn btn-success" id="mvStart">☁️ Префрли слики</button>' +
            '<button type="button" class="btn btn-danger" id="mvStop" style="display:none;">Стоп</button>' +
        '</div>' +
        '<div id="mvStatus" role="status" style="margin-top:1rem; font-weight:600;"></div>' +
        '<div id="mvErrors" style="margin-top:0.5rem; font-size:0.85rem; color:#c0392b; max-height:220px; overflow-y:auto; white-space:pre-wrap; word-break:break-all;"></div>';

    const tab = document.getElementById('bulk-tools');
    const deleteSection = document.getElementById('bulkDeleteBtn').closest('.admin-section');
    tab.insertBefore(section, deleteSection);

    const el = id => document.getElementById(id);

    el('mvStop').addEventListener('click', () => { stop = true; });
    window.addEventListener('beforeunload', e => { if (running) { e.preventDefault(); e.returnValue = ''; } });

    el('mvStart').addEventListener('click', async () => {
        const todo = getBulkFilteredProducts().filter(p => (p.images || []).some(isExternal));
        if (!todo.length) { alert('Нема надворешни слики за префрлање.'); return; }
        const total = todo.reduce((n, p) => n + p.images.filter(isExternal).length, 0);
        if (!confirm('Ќе се префрлат ' + total + ' слики од ' + todo.length + ' производи. Да продолжам?')) return;

        // Резервна копија од старите линкови
        downloadFile('stari-linkovi.json', JSON.stringify(todo.map(p => ({ id: p.id, name: p.name, images: p.images })), null, 2));

        running = true; stop = false;
        el('mvStart').disabled = true;
        el('mvStop').style.display = 'inline-block';
        el('mvErrors').textContent = '';

        const done = new Map();   // ист линк кај повеќе производи се качува само еднаш
        let ok = 0, failed = 0, index = 0;

        for (const p of todo) {
            if (stop) break;
            index++;
            const images = [];
            let changed = 0;

            for (const url of p.images) {
                if (!isExternal(url) || stop) { images.push(url); continue; }
                try {
                    if (!done.has(url)) done.set(url, await copyToCloudinary(url));
                    images.push(done.get(url));
                    changed++;
                } catch (err) {
                    images.push(url);   // при грешка останува стариот линк
                    failed++;
                    el('mvErrors').textContent += p.name + ' — ' + err.message + '\n' + url + '\n\n';
                }
                el('mvStatus').textContent = 'Производ ' + index + ' / ' + todo.length + ' · префрлени: ' + (ok + changed) + ' · грешки: ' + failed;
            }

            if (changed) {
                try {
                    await window.fbUpdateDoc(window.fbDoc(window.firebaseDb, 'products', p.id), { images });
                    ok += changed;
                } catch (err) {
                    failed += changed;
                    el('mvErrors').textContent += p.name + ' — не се зачува: ' + err.message + '\n';
                }
            }
        }

        running = false;
        el('mvStart').disabled = false;
        el('mvStop').style.display = 'none';
        el('mvStatus').textContent = (stop ? 'Запрено. ' : '✅ Готово. ') + 'Префрлени: ' + ok + ' · грешки: ' + failed;
        await loadProducts();
        updateBulkFilterMatchCount();
    });
})();
