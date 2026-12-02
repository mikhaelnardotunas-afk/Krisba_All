// Impor / template / ekspor Excel yang dipakai bersama oleh halaman-halaman admin & guru.
// - serverImport: data master (siswa, guru, kelas, mapel, pembagian tugas, kehadiran) divalidasi backend (/import/:entity)
// - clientPreview: impor yang dicocokkan di browser lalu disimpan lewat API halaman masing-masing
import { get, post, qs } from '../api.js';
import { App } from '../app.js';
import { icon, esc, toast, errorToast, openModal, $, busy, withLoading } from '../ui.js';
import { refs, invalidate } from '../common.js';
import { readSpreadsheet, rowsToObjects, downloadTemplate, exportWorkbook, normHeader } from './xlsx.js';

// ---------- Tombol standar: Template · Impor · Ekspor ----------
export function excelButtons({ template = true, imp = true, exp = true, size = '' } = {}) {
  const c = size ? ' btn-' + size : '';
  const ic = size === 'sm' ? 'icon-sm' : '';
  return (template ? `<button class="btn${c}" data-xl="template" title="Unduh template Excel">${icon('file', ic)}Template</button>` : '') +
    (imp ? `<button class="btn${c}" data-xl="import" title="Impor dari file Excel/CSV">${icon('upload', ic)}Impor Excel</button>` : '') +
    (exp ? `<button class="btn${c}" data-xl="export" title="Ekspor ke Excel">${icon('download', ic)}Ekspor</button>` : '');
}

// handlers: { template, import, export } - masing-masing fungsi async
export function bindExcel(root, handlers) {
  root.querySelectorAll('[data-xl]').forEach(b => {
    const fn = handlers[b.dataset.xl];
    if (!fn) { b.remove(); return; }
    b.onclick = e => { e.preventDefault(); busy(b, async () => { try { await fn(); } catch (er) { errorToast(er); } }); };
  });
}

export function pickFile(accept = '.xlsx,.xls,.csv,.txt') {
  return new Promise(resolve => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.onchange = () => { const f = inp.files[0] || null; inp.remove(); resolve(f); };
    window.addEventListener('focus', () => setTimeout(() => { if (inp.isConnected && !inp.files.length) { inp.remove(); resolve(null); } }, 800), { once: true });
    inp.click();
  });
}

// Baca sheet pertama (atau sheet "Data") menjadi objek berdasarkan peta kolom
export async function readRows(file, map) {
  const book = await readSpreadsheet(file);
  const name = book.names.find(n => /^data$/i.test(n)) || book.names[0];
  return rowsToObjects(book.sheets[name], map);
}

// Pencocokan siswa berdasarkan NISN, NIS, lalu nama
export function studentMatcher(students) {
  const z = v => String(v || '').trim().replace(/^0+/, '');
  const up = v => String(v || '').trim().toUpperCase().replace(/\s+/g, ' ');
  return r => {
    const n = z(r.nisn), s = String(r.nis || '').trim(), nm = up(r.name);
    return (n && students.find(x => z(x.nisn) === n)) || (s && students.find(x => String(x.nis || '').trim() === s)) || (nm && students.find(x => up(x.name) === nm)) || null;
  };
}

const ACT = { new: '<span class="badge green">Baru</span>', update: '<span class="badge blue">Ubah</span>', skip: '<span class="badge gray">Lewati</span>', error: '<span class="badge red">Error</span>' };

/**
 * Pratinjau impor yang diproses di browser.
 * items: [{ row, label, action: new|update|skip|error, msg }]
 * onApply(itemsToApply) dipanggil saat tombol simpan ditekan.
 */
export function clientPreview({ title = 'Pratinjau Impor', fileName = '', items, missing = [], onApply, applyLabel = 'Simpan', note = '' }) {
  const sum = { new: 0, update: 0, skip: 0, error: 0 };
  items.forEach(i => { sum[i.action] = (sum[i.action] || 0) + 1; });
  const go = items.filter(i => i.action === 'new' || i.action === 'update');
  openModal({
    title, size: 'lg',
    body: `<div class="btn-group mb-2"><span class="badge green">${sum.new} baru</span><span class="badge blue">${sum.update} diubah</span><span class="badge gray">${sum.skip} dilewati</span><span class="badge red">${sum.error} error</span></div>
      ${fileName ? `<p class="muted" style="margin:0 0 8px">File: <b>${esc(fileName)}</b></p>` : ''}
      ${missing.length ? `<div class="alert warn">${icon('alert')}<div>Kolom tidak ditemukan di file: <b>${missing.map(esc).join(', ')}</b>. Kolom tersebut diabaikan.</div></div>` : ''}
      ${note ? `<div class="alert info">${icon('info')}<div>${note}</div></div>` : ''}
      <div class="table-wrap" style="max-height:52vh"><table class="tbl tbl-compact"><thead><tr><th>Baris</th><th>Data</th><th>Aksi</th><th>Keterangan</th></tr></thead><tbody>
      ${items.slice(0, 1000).map(x => `<tr><td>${x.row ?? ''}</td><td>${esc(x.label || '')}</td><td>${ACT[x.action] || ''}</td><td style="font-size:12.5px">${esc(x.msg || '')}</td></tr>`).join('') || '<tr><td colspan="4" class="center muted">Tidak ada baris data</td></tr>'}
      </tbody></table></div>`,
    buttons: [{ label: 'Batal' }, ...(go.length ? [{ label: `${applyLabel} ${go.length} baris${sum.error ? ' (lewati error)' : ''}`, class: 'btn-primary', icon: 'save', onClick: async () => { await onApply(go); } }] : [])]
  });
}

// ===================== DATA MASTER (divalidasi backend) =====================
export function normDate(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) { const y = m[3].length === 2 ? (Number(m[3]) > 50 ? '19' : '20') + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return s;
}

export const ENTITIES = {
  students: {
    label: 'Data Siswa', map: { nis: ['nis'], nisn: ['nisn'], name: ['nama', 'namalengkap', 'namasiswa'], gender: ['jk', 'lp', 'jeniskelamin'], birth_place: ['tempatlahir'], birth_date: ['tanggallahir', 'tgllahir'], religion: ['agama'], address: ['alamat'], parent_name: ['namaorangtua', 'orangtua', 'namaortu'], parent_phone: ['hporangtua', 'nohp', 'hp'], class_name: ['kelas'], roll_no: ['noabsen', 'absen', 'no'], status: ['status'] },
    headers: ['NO ABSEN', 'NIS', 'NISN', 'NAMA', 'JK', 'TEMPAT LAHIR', 'TANGGAL LAHIR', 'AGAMA', 'ALAMAT', 'NAMA ORANG TUA', 'HP ORANG TUA', 'KELAS', 'STATUS'],
    sample: [[1, '2026001', '0012345678', 'ANDREAS LUMINTANG', 'L', 'Basaan', '2013-05-01', 'Kristen', 'Desa Basaan', 'Bapak Lumintang', '081234567890', 'VII A', 'aktif']],
    notes: ['NISN atau NIS wajib diisi dan menjadi kunci pencocokan data lama.', 'Tanggal lahir format YYYY-MM-DD.', 'JK diisi L atau P.', 'KELAS harus sudah dibuat pada tahun pelajaran yang dipilih.', 'STATUS: aktif / pindah / keluar / lulus.'],
    norm: r => ({ ...r, birth_date: normDate(r.birth_date) })
  },
  teachers: {
    label: 'Data Guru', map: { nip: ['nip'], nuptk: ['nuptk'], name: ['nama', 'namaguru', 'namalengkap'], gender: ['jk', 'lp'], phone: ['hp', 'nohp', 'telepon'], email: ['email'], username: ['username'], password: ['password', 'passwordawal'], subjects: ['mapel', 'kodemapel', 'matapelajaran'] },
    headers: ['NAMA', 'NIP', 'NUPTK', 'JK', 'HP', 'EMAIL', 'USERNAME', 'PASSWORD AWAL', 'MAPEL'],
    sample: [['Laurita Ruindungan, S.Pd.Gr', '', '', 'P', '0812...', '', 'laurita', 'Guru2026x', 'MTK, IPA']],
    notes: ['USERNAME & PASSWORD AWAL opsional; bila diisi akun login dibuat (password min. 8 karakter huruf & angka).', 'MAPEL berisi kode mapel dipisah koma.', 'Guru dicocokkan berdasarkan NIP, lalu nama.']
  },
  classes: {
    label: 'Data Kelas', map: { name: ['kelas', 'namakelas'], grade_level: ['tingkat'], report_label: ['labelrapor', 'label'], homeroom: ['walikelas', 'wali'], sort_order: ['urut', 'urutan'] },
    headers: ['KELAS', 'TINGKAT', 'LABEL RAPOR', 'WALI KELAS', 'URUT'], sample: [['VII A', 7, 'VII', 'Laurita Ruindungan, S.Pd.Gr', 1]], notes: ['WALI KELAS diisi nama/NIP/username guru yang sudah terdaftar.', 'Berlaku untuk tahun pelajaran yang sedang dipilih.']
  },
  subjects: {
    label: 'Mata Pelajaran', map: { code: ['kode', 'kodemapel'], name: ['nama', 'namamapel', 'matapelajaran'], group_name: ['kelompok'], kktp: ['kktp', 'kkm'], sort_order: ['urut', 'urutan'], active: ['aktif'] },
    headers: ['KODE', 'NAMA', 'KELOMPOK', 'KKTP', 'URUT', 'AKTIF'], sample: [['MTK', 'Matematika', 'A', 70, 5, 'Y']], notes: ['AKTIF diisi Y/N.', 'KKTP kosong = memakai KKTP umum sekolah.', 'Mapel dicocokkan berdasarkan KODE.']
  },
  assignments: {
    label: 'Pembagian Tugas', map: { teacher: ['guru', 'namaguru', 'nip', 'username'], subject: ['mapel', 'kodemapel', 'matapelajaran'], class_name: ['kelas'] },
    headers: ['GURU', 'MAPEL', 'KELAS'], sample: [['Laurita Ruindungan, S.Pd.Gr', 'MTK', 'VII A']], notes: ['GURU: nama/NIP/username. MAPEL: kode atau nama. Berlaku untuk semester yang sedang dipilih.', 'Satu baris = satu mapel di satu kelas.']
  },
  attendance: {
    label: 'Kehadiran Siswa', map: { nisn: ['nisn'], nis: ['nis'], name: ['nama'], present: ['hadir'], sick: ['sakit', 's'], permit: ['izin', 'ijin', 'i'], absent: ['tidakhadir', 'alpa', 'tanpaketerangan', 'tanpaket', 'a'] },
    headers: ['NO', 'NISN', 'NIS', 'NAMA', 'KELAS', 'HADIR', 'SAKIT', 'IZIN', 'TIDAK HADIR'], sample: [], notes: ['Format sama dengan aplikasi lama (NO;NISN;NIS;NAMA;KELAS;HADIR;SAKIT;IZIN;TIDAK HADIR).', 'Bisa file Excel atau CSV (pemisah ; , atau tab).', 'Berlaku untuk semester yang sedang dipilih.']
  }
};

export async function serverTemplate(ent) {
  const E = ENTITIES[ent];
  await downloadTemplate(`Template_${E.label.replace(/\s+/g, '_')}.xlsx`, E.headers, E.sample, E.notes);
}

// Pilih file -> validasi backend (simulasi) -> pratinjau -> simpan
export async function serverImport(ent, { file = null, onDone, update = false } = {}) {
  const E = ENTITIES[ent];
  file = file || await pickFile();
  if (!file) return;
  const { rows, missing } = await readRows(file, E.map);
  const parsed = rows.map(r => (E.norm ? E.norm(r) : r));
  if (!parsed.length) return toast('File tidak berisi baris data', 'warning');
  const send = (dry, upd) => post('/import/' + ent, { rows: parsed, dry_run: dry, update_existing: upd, skip_errors: true, semester_id: App.semester.id, year_id: App.semester.year_id }, { timeout: 180000 });
  let upd = update;
  let r = await withLoading('Memvalidasi data...', () => send(true, upd));
  const body = document.createElement('div');
  const draw = () => {
    const s = r.summary;
    body.innerHTML = `<div class="btn-group mb-2"><span class="badge green">${s.new} baru</span><span class="badge blue">${s.update} diperbarui</span><span class="badge gray">${s.skip} dilewati</span><span class="badge red">${s.error} error</span></div>
      <p class="muted" style="margin:0 0 8px">File: <b>${esc(file.name)}</b> · ${esc(E.label)} · ${esc(App.semLabel())}</p>
      <label class="check mb-2"><input type="checkbox" data-upd${upd ? ' checked' : ''}> Perbarui data lama yang sudah ada (bila tidak dicentang, data lama dilewati)</label>
      ${missing.length ? `<div class="alert warn">${icon('alert')}<div>Kolom tidak ditemukan: ${missing.map(esc).join(', ')}</div></div>` : ''}
      <div class="table-wrap" style="max-height:50vh"><table class="tbl tbl-compact"><thead><tr><th>Baris</th><th>Data</th><th>Aksi</th><th>Keterangan</th></tr></thead><tbody>
      ${r.rows.map(x => `<tr><td>${(parsed[x.index - 1] || {})._row || x.index}</td><td>${esc(x.label)}</td><td>${{ new: ACT.new, update: '<span class="badge blue">Perbarui</span>', skip: ACT.skip, error: ACT.error }[x.action]}</td><td style="font-size:12.5px">${x.messages.map(esc).join('; ')}</td></tr>`).join('')}</tbody></table></div>`;
    $('[data-upd]', body).onchange = async e => {
      upd = e.target.checked;
      try { r = await withLoading('Memvalidasi ulang...', () => send(true, upd)); draw(); m.buttons[1].disabled = r.summary.new + r.summary.update === 0; } catch (er) { errorToast(er); }
    };
  };
  draw();
  const m = openModal({
    title: 'Pratinjau Impor ' + E.label, size: 'lg', body,
    buttons: [{ label: 'Batal' }, {
      label: 'Simpan', class: 'btn-primary', icon: 'save', onClick: async () => {
        const res = await send(false, upd);
        toast(`Impor selesai: ${res.summary.new} baru, ${res.summary.update} diperbarui${res.summary.error ? `, ${res.summary.error} baris dilewati karena error` : ''}`, 'success');
        invalidate();
        if (onDone) await onDone(res);
      }
    }]
  });
  m.buttons[1].disabled = r.summary.new + r.summary.update === 0;
}

// Ekspor data master (format kolom sama dengan template, sehingga bisa diimpor ulang)
export const EXPORTERS = {
  students: {
    file: () => `Data_Siswa_${App.semester.year_name.replace('/', '-')}.xlsx`,
    rows: async () => (await get('/students' + qs({ year_id: App.semester.year_id }))).map(r => [r.roll_no || '', r.nis || '', r.nisn || '', r.name, r.gender || '', r.birth_place || '', r.birth_date || '', r.religion || '', r.address || '', r.parent_name || '', r.parent_phone || '', r.class_name || '', r.status]),
    textCols: [1, 2, 10]
  },
  teachers: {
    file: () => 'Data_Guru.xlsx',
    headers: ['NAMA', 'NIP', 'NUPTK', 'JK', 'HP', 'EMAIL', 'USERNAME', 'PASSWORD AWAL', 'MAPEL', 'WALI KELAS', 'STATUS'],
    rows: async () => { invalidate('teachers'); return (await refs.teachers()).map(t => [t.name, t.nip || '', t.nuptk || '', t.gender || '', t.phone || '', t.email || '', t.username || '', '', t.subjects.map(s => s.code).join(', '), t.homeroom.join(', '), t.active ? 'Aktif' : 'Nonaktif']); },
    textCols: [1, 2, 4, 6]
  },
  classes: {
    file: () => `Data_Kelas_${App.semester.year_name.replace('/', '-')}.xlsx`,
    headers: ['KELAS', 'TINGKAT', 'LABEL RAPOR', 'WALI KELAS', 'URUT', 'JUMLAH SISWA'],
    rows: async () => { invalidate('classes'); return (await refs.classes()).map(c => [c.name, c.grade_level, c.report_label || '', c.homeroom_name || '', c.sort_order, c.students]); }
  },
  subjects: {
    file: () => 'Mata_Pelajaran.xlsx',
    rows: async () => (await get('/subjects')).map(s => [s.code, s.name, s.group_name, s.kktp ?? '', s.sort_order, s.active ? 'Y' : 'N']),
    textCols: [0]
  },
  assignments: {
    file: () => `Pembagian_Tugas_${App.semLabel().replace(/[^\w]+/g, '_')}.xlsx`,
    rows: async () => (await get('/assignments' + qs({ semester_id: App.semester.id }))).map(a => [a.teacher_name, a.subject_code, a.class_name]),
    title: () => 'PEMBAGIAN TUGAS MENGAJAR', subtitle: () => App.semLabel()
  }
};

export async function serverExport(ent) {
  const X = EXPORTERS[ent], E = ENTITIES[ent];
  const headers = X.headers || E.headers;
  const rows = await X.rows();
  await exportWorkbook(X.file(), [{ name: E.label.slice(0, 31), title: X.title ? X.title() : undefined, subtitle: X.subtitle ? X.subtitle() : undefined, headers, rows, textCols: X.textCols || [], widths: headers.map(h => Math.max(10, Math.min(36, h.length + 6))) }]);
}

// Tombol Template/Impor/Ekspor untuk halaman data master
export function bindServerExcel(root, ent, onDone) {
  bindExcel(root, {
    template: () => serverTemplate(ent),
    import: () => serverImport(ent, { onDone }),
    export: EXPORTERS[ent] ? () => serverExport(ent) : null
  });
}

export { normHeader };
