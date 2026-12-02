// Deskripsi rapor per mapel: kompetensi paling dikuasai & perlu ditingkatkan dari bank deskripsi
// (terisi otomatis dari bank sesuai mapel, kelas & semester), kalimat rapor dapat langsung diedit.
// Mendukung template, impor, dan ekspor Excel.
import { get, put, post, qs } from '../api.js';
import { App } from '../app.js';
import { icon, esc, toast, errorToast, openModal, $, $$, busy, fmtNum, promptDialog } from '../ui.js';
import { describe, scalesFor, predicateOf } from './describe.js';
import { exportWorkbook } from './xlsx.js';
import { excelButtons, bindExcel, pickFile, readRows, studentMatcher, clientPreview } from './importer.js';

const on = v => v === undefined || v === null || v === '' ? true : v === '1' || v === 1 || v === true;
const KIND = { dikuasai: 'Dikuasai', ditingkatkan: 'Ditingkatkan', '': 'Keduanya' };

export async function mountDeskripsi(root, { semesterId, subjectId, classId }) {
  const q = qs({ semester_id: semesterId, subject_id: subjectId, class_id: classId });
  let data = await get('/comments' + q);
  const dirty = new Map();
  let autoCount = 0;
  const s = App.settings;
  const sc = scalesFor(data.scales, subjectId);
  const style = s.format_raport === 'kementerian' ? 'kementerian' : 'semester';
  const autoOn = () => on(s.deskripsi_otomatis_bank) && (s.mode_deskripsi || 'template') === 'template';
  const val = (st, f) => (dirty.has(st.id) && f in dirty.get(st.id) ? dirty.get(st.id)[f] : (st.comment ? st.comment[f] || '' : ''));
  const generated = st => describe({ settings: s, nama: st.name, mapel: data.subject.name, score: st.final, comment: { mastered: val(st, 'mastered'), improve: val(st, 'improve'), custom_text: '' }, scales: sc, style });
  const sentence = st => val(st, 'custom_text') || generated(st);
  const isEmpty = st => !(st.comment && (st.comment.mastered || st.comment.improve || st.comment.custom_text));

  // Pilihan bank: yang jenisnya sesuai ditampilkan lebih dulu
  const bankOpts = (cur, field) => {
    const want = field === 'improve' ? 'ditingkatkan' : 'dikuasai';
    const fit = data.bank.filter(b => b.kind === want || !b.kind), other = data.bank.filter(b => b.kind && b.kind !== want);
    const o = b => `<option${b.text === cur ? ' selected' : ''}>${esc(b.text)}</option>`;
    return `<option value="">— pilih —</option>` +
      (other.length ? `<optgroup label="${field === 'improve' ? 'Perlu ditingkatkan' : 'Paling dikuasai'}">${fit.map(o).join('')}</optgroup><optgroup label="Lainnya">${other.map(o).join('')}</optgroup>` : fit.map(o).join('')) +
      (cur && !data.bank.some(b => b.text === cur) ? `<option selected>${esc(cur)}</option>` : '');
  };

  // Isi otomatis dari bank untuk siswa yang belum memiliki deskripsi
  function autofill() {
    autoCount = 0;
    const d = data.bank_default || {};
    if (!autoOn() || !(d.mastered || d.improve)) return;
    data.students.forEach(st => {
      if (st.finalized || !isEmpty(st) || dirty.has(st.id)) return;
      dirty.set(st.id, { mastered: d.mastered || '', improve: d.improve || '' });
      autoCount++;
    });
  }

  function render() {
    const filled = data.students.filter(st => val(st, 'mastered') || val(st, 'improve') || val(st, 'custom_text')).length;
    const d = data.bank_default || {};
    root.innerHTML = `
      ${!data.report_type_set ? `<div class="alert warn">${icon('info')}<div>Nilai akhir rapor semester ini belum ditentukan admin, sehingga predikat belum tampil.</div></div>` : ''}
      ${autoCount ? `<div class="alert info">${icon('zap')}<div><b>${autoCount} siswa</b> terisi otomatis dari Bank Deskripsi (${esc(data.subject.name)} · kelas ${esc(String(data.class.grade_level))} · semester ${esc(data.semester.name || '')}). Periksa, ubah bila perlu, lalu klik <b>Simpan</b>.</div></div>` : ''}
      ${autoOn() && !data.bank.length ? `<div class="alert warn">${icon('info')}<div>Bank deskripsi untuk mapel/kelas/semester ini masih kosong, sehingga deskripsi belum dapat terisi otomatis. Tambahkan lewat tombol <b>Tambah ke bank</b> atau menu Bank Deskripsi (bisa impor Excel).</div></div>` : ''}
      <div class="toolbar"><span class="muted">${icon('checkCircle', 'icon-sm')} ${filled}/${data.students.length} siswa berdeskripsi · Mode: <b>${esc({ template: 'template + bank deskripsi', otomatis: 'otomatis dari predikat', manual: 'manual' }[s.mode_deskripsi] || s.mode_deskripsi)}</b>${d.mastered || d.improve ? ` · Bawaan: <span class="chip" title="${esc(d.mastered || '')}">Dikuasai</span><span class="chip" title="${esc(d.improve || '')}">Ditingkatkan</span>` : ''}</span><div class="grow"></div>
        <div class="btn-group">${excelButtons({ size: 'sm' })}</div>
        <button class="btn btn-sm" id="d-bank">${icon('plus', 'icon-sm')}Tambah ke bank</button><button class="btn btn-sm" id="d-mass">${icon('zap', 'icon-sm')}Isi massal</button><button class="btn btn-primary btn-sm" id="d-save" disabled>${icon('save')}Simpan</button></div>
      <div class="table-wrap" style="max-height:68vh"><table class="tbl tbl-compact"><thead><tr><th>No</th><th>Nama</th><th>Nilai</th><th style="min-width:220px">Paling dikuasai</th><th style="min-width:220px">Perlu ditingkatkan</th><th style="min-width:340px">Kalimat rapor <span class="soft" style="font-weight:400">(bisa diedit langsung)</span></th></tr></thead><tbody>
      ${data.students.map((st, i) => {
        const g = predicateOf(st.final, sc);
        const dis = st.finalized ? ' disabled' : '';
        const man = !!val(st, 'custom_text');
        const ch = dirty.has(st.id) ? ' style="background:#fff8e1"' : '';
        return `<tr data-sid="${st.id}"><td>${st.roll_no || i + 1}</td><td style="white-space:nowrap">${esc(st.name)}${st.finalized ? ` <span class="badge gray" title="Rapor sudah difinalkan">${icon('lock', 'icon-sm')}</span>` : ''}</td><td class="c"><b>${fmtNum(st.final)}</b>${g ? `<div class="badge navy">${esc(g.predicate)}</div>` : ''}</td>
          <td><select class="input-sm" data-f="mastered"${dis}${ch}>${bankOpts(val(st, 'mastered'), 'mastered')}</select></td>
          <td><select class="input-sm" data-f="improve"${dis}${ch}>${bankOpts(val(st, 'improve'), 'improve')}</select></td>
          <td><textarea class="input-sm" data-txt rows="3" style="width:100%;font-size:12.5px${man ? ';border-color:var(--gold, #c9a227)' : ''}" placeholder="Tulis deskripsi..."${dis}>${esc(sentence(st))}</textarea>
            <div class="flex gap-1" style="align-items:center;font-size:11.5px"><span class="soft" data-mode>${man ? 'Teks diedit manual' : 'Otomatis dari pilihan & nilai'}</span><span class="grow"></span><button class="btn btn-xs btn-ghost" data-reset${man ? '' : ' style="display:none"'}${dis} title="Kembali ke kalimat otomatis">${icon('undo', 'icon-sm')}Otomatis</button></div></td></tr>`;
      }).join('')}</tbody></table></div>`;
    $('#d-save', root).onclick = e => busy(e.currentTarget, save);
    $('#d-mass', root).onclick = mass;
    $('#d-bank', root).onclick = addBank;
    bindExcel(root, { template: templateXlsx, import: importXlsx, export: exportXlsx });
    upd();
  }
  const upd = () => { const b = $('#d-save', root); if (b) { b.disabled = !dirty.size; b.innerHTML = `${icon('save')}Simpan${dirty.size ? ` (${dirty.size})` : ''}`; } };
  const setF = (sid, f, v) => { if (!dirty.has(sid)) dirty.set(sid, {}); dirty.get(sid)[f] = v; upd(); };
  const refreshRow = (tr, st) => {
    const man = !!val(st, 'custom_text');
    const ta = $('[data-txt]', tr);
    if (!man && document.activeElement !== ta) ta.value = generated(st);
    ta.style.borderColor = man ? 'var(--gold, #c9a227)' : '';
    $('[data-mode]', tr).textContent = man ? 'Teks diedit manual' : 'Otomatis dari pilihan & nilai';
    $('[data-reset]', tr).style.display = man ? '' : 'none';
  };
  root.addEventListener('change', e => {
    const tr = e.target.closest('tr[data-sid]');
    if (!tr || !e.target.dataset.f) return;
    setF(tr.dataset.sid, e.target.dataset.f, e.target.value);
    refreshRow(tr, data.students.find(x => x.id === tr.dataset.sid));
    e.target.style.background = '#fff8e1';
  });
  root.addEventListener('input', e => {
    if (!e.target.matches('[data-txt]')) return;
    const tr = e.target.closest('tr[data-sid]');
    const st = data.students.find(x => x.id === tr.dataset.sid);
    const v = e.target.value.trim();
    // teks sama dengan kalimat otomatis = tidak dianggap manual
    setF(st.id, 'custom_text', v && v !== generated(st).trim() ? e.target.value : '');
    e.target.style.background = '#fff8e1';
    refreshRow(tr, st);
  });
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-reset]');
    if (!b) return;
    const tr = b.closest('tr');
    const st = data.students.find(x => x.id === tr.dataset.sid);
    setF(st.id, 'custom_text', '');
    $('[data-txt]', tr).value = generated(st);
    refreshRow(tr, st);
  });
  function mass() {
    const d = data.bank_default || {};
    openModal({
      title: 'Isi Massal Deskripsi', size: 'sm',
      body: `<div class="field mb-2"><label>Paling dikuasai</label><select id="m1">${bankOpts(d.mastered || '', 'mastered')}</select></div><div class="field mb-2"><label>Perlu ditingkatkan</label><select id="m2">${bankOpts(d.improve || '', 'improve')}</select></div>
        <label class="check"><input type="checkbox" id="m3" checked> Hanya siswa yang masih kosong</label><label class="check"><input type="checkbox" id="m4"> Hapus teks manual (kembali ke kalimat otomatis)</label>
        <p class="muted mt-2" style="font-size:12px">Pilihan awal = deskripsi bawaan dari Bank Deskripsi.</p>`,
      buttons: [{ label: 'Batal' }, { label: 'Terapkan', class: 'btn-primary', onClick: m => {
        const a = $('#m1', m.body).value, b = $('#m2', m.body).value, only = $('#m3', m.body).checked, clr = $('#m4', m.body).checked;
        data.students.forEach(st => { if (st.finalized || (only && (val(st, 'mastered') || val(st, 'improve') || val(st, 'custom_text')))) return; if (a) setF(st.id, 'mastered', a); if (b) setF(st.id, 'improve', b); if (clr) setF(st.id, 'custom_text', ''); });
        render();
      } }]
    });
  }
  async function addBank() {
    const t = await promptDialog('Teks deskripsi baru (satu baris = satu deskripsi). Ditambahkan untuk kelas & semester ini, jenis "Keduanya" — ubah jenisnya di menu Bank Deskripsi bila perlu.', { title: 'Tambah ke Bank Deskripsi ' + data.subject.name, multiline: true });
    if (!t) return;
    try {
      const items = t.split(/\r?\n/).map(x => x.trim()).filter(Boolean).map(text => ({ subject_id: subjectId, grade_level: String(data.class.grade_level), term: String(data.semester.term || 'Semua'), text }));
      await post('/description-bank', { items });
      const fresh = await get('/comments' + q);
      data.bank = fresh.bank;
      data.bank_default = fresh.bank_default;
      render();
      toast(`${items.length} deskripsi ditambahkan`, 'success');
    } catch (e) { errorToast(e); }
  }
  async function save() {
    try {
      const rows = [...dirty].map(([sid, d]) => {
        const st = data.students.find(x => x.id === sid);
        return { student_id: sid, mastered: d.mastered ?? val(st, 'mastered'), improve: d.improve ?? val(st, 'improve'), custom_text: d.custom_text ?? val(st, 'custom_text') };
      }).filter(r => !data.students.find(x => x.id === r.student_id).finalized || App.user.role === 'admin');
      if (!rows.length) return;
      await put('/comments', { semester_id: semesterId, subject_id: subjectId, class_id: classId, rows });
      toast(`Deskripsi ${rows.length} siswa disimpan`, 'success');
      dirty.clear();
      data = await get('/comments' + q);
      autoCount = 0;
      render();
    } catch (e) { errorToast(e); }
  }

  // ---------- Excel ----------
  const fname = k => `${k}_Deskripsi_${data.subject.code || data.subject.name}_${data.class.name}.xlsx`.replace(/[^\w.-]+/g, '_');
  const bankSheet = () => ({ name: 'Bank Deskripsi', headers: ['JENIS', 'DESKRIPSI'], rows: data.bank.map(b => [KIND[b.kind || ''], b.text]), widths: [14, 90] });
  async function templateXlsx() {
    await exportWorkbook(fname('Template'), [
      { name: 'Data', headers: ['NO', 'NISN', 'NAMA', 'PALING DIKUASAI', 'PERLU DITINGKATKAN', 'DESKRIPSI MANUAL'], rows: data.students.map((st, i) => [st.roll_no || i + 1, st.nisn || '', st.name, val(st, 'mastered'), val(st, 'improve'), val(st, 'custom_text')]), textCols: [1], widths: [5, 14, 32, 50, 50, 60], wrap: true },
      bankSheet(),
      { name: 'Petunjuk', headers: ['Petunjuk Pengisian'], rows: [
        [`Mapel ${data.subject.name} · Kelas ${data.class.name} · ${App.semLabel()}`],
        ['Siswa dicocokkan berdasarkan NISN, atau nama bila NISN kosong. Jangan mengubah judul kolom.'],
        ['PALING DIKUASAI & PERLU DITINGKATKAN: salin teks dari sheet "Bank Deskripsi" atau tulis sendiri (tanpa nama siswa).'],
        ['Kalimat rapor disusun otomatis dari kedua kolom tersebut dan predikat nilai siswa.'],
        ['DESKRIPSI MANUAL (opsional): bila diisi, kalimat ini dipakai apa adanya di rapor menggantikan kalimat otomatis.'],
        ['Kolom yang dikosongkan akan mengosongkan isian siswa tersebut. Hapus kolomnya bila tidak ingin mengubah isian itu.']
      ], widths: [120] }
    ]);
    toast('Template diunduh', 'success');
  }
  async function exportXlsx() {
    await exportWorkbook(fname('Ekspor'), [
      { name: 'Deskripsi', title: `DESKRIPSI RAPOR ${data.subject.name.toUpperCase()} KELAS ${data.class.name}`, subtitle: App.semLabel(), headers: ['NO', 'NISN', 'NAMA', 'NILAI', 'PREDIKAT', 'PALING DIKUASAI', 'PERLU DITINGKATKAN', 'DESKRIPSI MANUAL', 'KALIMAT RAPOR'],
        rows: data.students.map((st, i) => { const g = predicateOf(st.final, sc); return [st.roll_no || i + 1, st.nisn || '', st.name, st.final ?? '', g ? g.predicate : '', val(st, 'mastered'), val(st, 'improve'), val(st, 'custom_text'), sentence(st)]; }),
        textCols: [1], widths: [5, 14, 30, 8, 9, 40, 40, 40, 70], wrap: true },
      bankSheet()
    ]);
  }
  async function importXlsx() {
    const f = await pickFile();
    if (!f) return;
    const { rows, missing } = await readRows(f, { nisn: ['nisn'], nis: ['nis'], name: ['nama', 'namasiswa', 'namalengkap'], mastered: ['palingdikuasai', 'dikuasai', 'kompetensidikuasai'], improve: ['perluditingkatkan', 'ditingkatkan', 'kompetensiditingkatkan'], custom_text: ['deskripsimanual', 'teksmanual', 'manual'] });
    const fields = ['mastered', 'improve', 'custom_text'].filter(k => !missing.includes(k));
    if (!fields.length) throw new Error('Kolom PALING DIKUASAI / PERLU DITINGKATKAN / DESKRIPSI MANUAL tidak ditemukan. Gunakan template yang disediakan.');
    const find = studentMatcher(data.students);
    const lab = { mastered: 'Dikuasai', improve: 'Ditingkatkan', custom_text: 'Manual' };
    const seen = new Set();
    const items = rows.map(r => {
      const st = find(r);
      if (!st) return { row: r._row, label: r.name || r.nisn, action: 'error', msg: 'Siswa tidak ditemukan di kelas ini' };
      if (seen.has(st.id)) return { row: r._row, label: st.name, action: 'error', msg: 'Siswa muncul dua kali' };
      seen.add(st.id);
      if (st.finalized && App.user.role !== 'admin') return { row: r._row, label: st.name, action: 'error', msg: 'Rapor sudah difinalkan' };
      const patch = {};
      fields.forEach(k => { const v = String(r[k] ?? '').trim().slice(0, 2000); if (v !== String(val(st, k) || '').trim()) patch[k] = v; });
      if (!Object.keys(patch).length) return { row: r._row, label: st.name, action: 'skip', msg: 'Tidak berubah' };
      return { row: r._row, label: st.name, action: 'update', msg: Object.keys(patch).map(k => lab[k]).join(', '), sid: st.id, patch };
    });
    clientPreview({ title: 'Pratinjau Impor Deskripsi', fileName: f.name, items, missing: missing.filter(m => !['nis', 'nisn', 'name'].includes(m)), applyLabel: 'Terapkan & simpan', onApply: async go => {
      go.forEach(x => Object.entries(x.patch).forEach(([k, v]) => setF(x.sid, k, v)));
      await save();
    } });
  }

  autofill();
  render();
}
