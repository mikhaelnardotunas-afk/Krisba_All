// Data master: siswa, guru, kelas, mapel, wali kelas, pembagian tugas, ekskul, bank deskripsi, pengguna.
import { get, post, put, del, qs } from '../api.js';
import { App, pageHead } from '../app.js';
import { icon, esc, toast, errorToast, formModal, confirmDialog, openModal, DataTable, fmtDate, $, $$, busy, promptDialog, fmtNum } from '../ui.js';
import { refs, invalidate, opt } from '../common.js';
import { exportWorkbook } from '../shared/xlsx.js';
import { excelButtons, bindExcel, bindServerExcel, serverImport, serverTemplate, pickFile, readRows, clientPreview } from '../shared/importer.js';

const statusBadgeS = s => `<span class="badge ${{ aktif: 'green', pindah: 'yellow', keluar: 'red', lulus: 'blue' }[s] || 'gray'}">${esc(s)}</span>`;

// ===================== SISWA =====================
export async function studentsPage(el) {
  const classes = await refs.classes();
  let rows = await get('/students' + qs({ year_id: App.semester.year_id, all: 1 }));
  el.innerHTML = pageHead('Data Siswa', `${esc(App.semester.year_name)} · ${rows.filter(r => r.class_id).length} siswa berkelas`,
    `${excelButtons()}<button class="btn btn-primary" id="add">${icon('plus')}Tambah Siswa</button>`) +
    `<div class="card"><div class="card-body" id="tbl"></div></div>`;
  const fields = (isNew) => [
    { name: 'nis', label: 'NIS' }, { name: 'nisn', label: 'NISN', help: 'Angka saja' },
    { name: 'name', label: 'Nama lengkap', required: true, full: true },
    { name: 'gender', label: 'Jenis kelamin', type: 'select', placeholder: '-', options: [{ value: 'L', label: 'Laki-laki' }, { value: 'P', label: 'Perempuan' }] },
    { name: 'religion', label: 'Agama' },
    { name: 'birth_place', label: 'Tempat lahir' }, { name: 'birth_date', label: 'Tanggal lahir', type: 'date' },
    { name: 'address', label: 'Alamat', type: 'textarea', full: true, rows: 2 },
    { name: 'parent_name', label: 'Nama orang tua/wali' }, { name: 'parent_phone', label: 'No. HP orang tua' },
    { name: 'class_id', label: `Kelas (${App.semester.year_name})`, type: 'select', placeholder: '— belum berkelas —', options: classes.map(c => ({ value: c.id, label: c.name })) },
    { name: 'roll_no', label: 'No. absen', type: 'number', min: 1 },
    { name: 'status', label: 'Status siswa', type: 'select', options: ['aktif', 'pindah', 'keluar', 'lulus'].map(v => ({ value: v, label: v })), value: 'aktif' }
  ];
  const reload = async () => { rows = await get('/students' + qs({ year_id: App.semester.year_id, all: 1 })); dt.setRows(rows); };
  const edit = (r) => formModal({
    title: r ? 'Ubah Data Siswa' : 'Tambah Siswa', size: 'lg', fields: fields(!r), values: r || { status: 'aktif' },
    onSubmit: async d => {
      if (d.roll_no === '') delete d.roll_no;
      if (!d.class_id) delete d.class_id;
      if (r) await put('/students/' + r.id, d); else await post('/students', d);
      toast('Data siswa disimpan', 'success'); invalidate('classes'); await reload();
    }
  });
  const dt = new DataTable($('#tbl', el), {
    rows, selectable: true, pageSize: 50,
    searchKeys: ['name', 'nis', 'nisn', 'class_name'], searchPlaceholder: 'Cari nama, NIS, NISN...',
    filters: [
      { key: 'class_id', label: 'Kelas', options: [...classes.map(c => ({ value: c.id, label: c.name })), { value: '__none', label: 'Belum berkelas' }], match: (r, v) => (v === '__none' ? !r.class_id : r.class_id === v) },
      { key: 'status', label: 'Status', options: ['aktif', 'pindah', 'keluar', 'lulus'].map(v => ({ value: v, label: v })) },
      { key: 'gender', label: 'L/P', options: [{ value: 'L', label: 'Laki-laki' }, { value: 'P', label: 'Perempuan' }] }
    ],
    toolbar: `<button class="btn btn-sm" data-bulk="move" disabled>${icon('arrowUp', 'icon-sm')}Pindah kelas</button><button class="btn btn-sm" data-bulk="renum">${icon('sliders', 'icon-sm')}Urutkan absen A–Z</button><button class="btn btn-sm btn-danger" data-bulk="del" disabled>${icon('trash', 'icon-sm')}Hapus</button>`,
    columns: [
      { key: 'roll_no', label: 'No', width: '50px', cls: 'c' },
      { key: 'nis', label: 'NIS', cls: 'mono' }, { key: 'nisn', label: 'NISN', cls: 'mono' },
      { key: 'name', label: 'Nama Lengkap', render: r => `<b>${esc(r.name)}</b>` },
      { key: 'gender', label: 'L/P', cls: 'c' },
      { key: 'class_name', label: 'Kelas', render: r => r.class_name ? `<span class="chip">${esc(r.class_name)}</span>` : '<span class="soft">—</span>' },
      { key: 'birth_date', label: 'Tempat, Tgl Lahir', render: r => esc([r.birth_place, r.birth_date ? fmtDate(r.birth_date) : ''].filter(Boolean).join(', ')) },
      { key: 'status', label: 'Status', render: r => statusBadgeS(r.status) },
      { label: '', sortable: false, cls: 'actions', render: () => `<button class="btn btn-xs btn-icon" data-act="hist" title="Riwayat kelas">${icon('history', 'icon-sm')}</button><button class="btn btn-xs btn-icon" data-act="edit" title="Ubah">${icon('edit', 'icon-sm')}</button><button class="btn btn-xs btn-icon btn-danger" data-act="del" title="Hapus">${icon('trash', 'icon-sm')}</button>` }
    ],
    onSelect: ids => $$('[data-bulk="move"],[data-bulk="del"]', el).forEach(b => { b.disabled = !ids.length; }),
    onAction: async (a, r) => {
      try {
        if (a === 'edit') edit(r);
        if (a === 'hist') {
          const h = await get(`/students/${r.id}/history`);
          openModal({ title: 'Riwayat Kelas: ' + r.name, body: h.length ? `<ul class="list-plain">${h.map(x => `<li><b>${esc(x.year_name)}</b><span class="grow"></span><span class="chip">${esc(x.class_name)}</span>${x.roll_no ? ` No. ${x.roll_no}` : ''}</li>`).join('')}</ul>` : 'Belum ada riwayat kelas.' });
        }
        if (a === 'del') {
          if (!(await confirmDialog(`Hapus siswa ${r.name}? Siswa yang sudah memiliki nilai tidak dapat dihapus (ubah status menjadi pindah/keluar).`, { danger: true }))) return;
          await del('/students/' + r.id); toast('Siswa dihapus', 'success'); await reload();
        }
      } catch (e) { errorToast(e); }
    }
  });
  $('#add', el).onclick = () => edit(null);
  const exportSiswa = () => exportWorkbook(`Data_Siswa_${App.semester.year_name.replace('/', '-')}.xlsx`, [{
    name: 'Siswa', title: 'DATA SISWA ' + App.settings.nama_sekolah, subtitle: 'Tahun Pelajaran ' + App.semester.year_name,
    headers: ['No', 'NIS', 'NISN', 'Nama', 'L/P', 'Kelas', 'No Absen', 'Tempat Lahir', 'Tanggal Lahir', 'Agama', 'Alamat', 'Orang Tua', 'HP Orang Tua', 'Status'],
    rows: dt.filtered().map((r, i) => [i + 1, r.nis || '', r.nisn || '', r.name, r.gender || '', r.class_name || '', r.roll_no || '', r.birth_place || '', r.birth_date || '', r.religion || '', r.address || '', r.parent_name || '', r.parent_phone || '', r.status]),
    textCols: [1, 2, 12], widths: [5, 10, 13, 32, 5, 8, 8, 14, 12, 10, 30, 22, 14, 9]
  }]);
  bindExcel(el, { template: () => serverTemplate('students'), import: () => serverImport('students', { onDone: reload }), export: exportSiswa });
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-bulk]');
    if (!b) return;
    const ids = [...dt.selected];
    try {
      if (b.dataset.bulk === 'move') {
        openModal({
          title: `Pindah ${ids.length} siswa ke kelas`, size: 'sm',
          body: `<div class="field"><label>Kelas tujuan (${esc(App.semester.year_name)})</label><select id="mv">${opt(classes, 'id', 'name')}</select></div>`,
          buttons: [{ label: 'Batal' }, { label: 'Pindahkan', class: 'btn-primary', onClick: async m => { await post('/students/move', { ids, class_id: $('#mv', m.body).value }); toast('Siswa dipindahkan', 'success'); dt.clearSelection(); invalidate('classes'); await reload(); } }]
        });
      } else if (b.dataset.bulk === 'del') {
        if (!(await confirmDialog(`Hapus ${ids.length} siswa terpilih? Siswa yang sudah memiliki nilai akan dilewati.`, { danger: true }))) return;
        const r = await post('/students/bulk-delete', { ids });
        toast(`${r.deleted} siswa dihapus${r.blocked.length ? `, ${r.blocked.length} dilewati karena sudah memiliki nilai` : ''}`, r.blocked.length ? 'warning' : 'success');
        dt.clearSelection(); await reload();
      } else if (b.dataset.bulk === 'renum') {
        const cid = dt.fv.class_id;
        if (!cid || cid === '__none') return toast('Pilih filter kelas terlebih dahulu', 'warning');
        if (!(await confirmDialog('Urutkan ulang nomor absen kelas ini berdasarkan abjad nama?'))) return;
        await post('/students/renumber', { class_id: cid }); toast('Nomor absen diurutkan', 'success'); await reload();
      }
    } catch (er) { errorToast(er); }
  });
}

// ===================== GURU =====================
export async function teachersPage(el) {
  const subjects = await refs.subjects();
  let rows = await get('/teachers');
  el.innerHTML = pageHead('Data Guru', 'Akun login guru dibuat bersama data guru.',
    `${excelButtons()}<button class="btn btn-primary" id="add">${icon('plus')}Tambah Guru</button>`) + `<div class="card"><div class="card-body" id="tbl"></div></div>`;
  const reload = async () => { invalidate('teachers'); rows = await get('/teachers'); dt.setRows(rows); };
  const subjOpts = subjects.map(s => ({ value: s.id, label: s.name }));
  const edit = r => formModal({
    title: r ? 'Ubah Data Guru' : 'Tambah Guru', size: 'lg',
    values: r ? { ...r, subject_ids: r.subjects.map(s => s.id) } : { active: 1 },
    fields: [
      { name: 'name', label: 'Nama lengkap (dengan gelar)', required: true, full: true },
      { name: 'nip', label: 'NIP' }, { name: 'nuptk', label: 'NUPTK' },
      { name: 'gender', label: 'Jenis kelamin', type: 'select', placeholder: '-', options: [{ value: 'L', label: 'Laki-laki' }, { value: 'P', label: 'Perempuan' }] },
      { name: 'phone', label: 'No. HP' }, { name: 'email', label: 'Email', type: 'email' },
      { name: 'active', label: 'Guru aktif (dapat login)', type: 'switch' },
      { type: 'section', label: 'Akun login' },
      { name: 'username', label: 'Username', required: !r || !r.username, autocomplete: 'off' },
      { name: 'password', label: r ? 'Reset password (kosongkan bila tidak diubah)' : 'Password awal', type: 'password', required: !r, help: 'Min. 8 karakter, huruf & angka. Guru wajib menggantinya saat login pertama.', autocomplete: 'new-password' },
      { name: 'subject_ids', label: 'Mata pelajaran yang diampu', type: 'multiselect', options: subjOpts, full: true }
    ],
    onSubmit: async d => {
      if (!d.password) delete d.password;
      if (r) await put('/teachers/' + r.id, d); else await post('/teachers', d);
      toast('Data guru disimpan', 'success'); await reload();
    }
  });
  const dt = new DataTable($('#tbl', el), {
    rows, searchKeys: ['name', 'nip', 'nuptk', 'username'],
    filters: [{ key: 'active', label: 'Status', options: [{ value: '1', label: 'Aktif' }, { value: '0', label: 'Nonaktif' }], match: (r, v) => String(r.active) === v }],
    columns: [
      { key: 'name', label: 'Nama Guru', render: r => `<b>${esc(r.name)}</b><div class="soft mono" style="font-size:11.5px">${esc(r.nip ? 'NIP ' + r.nip : r.nuptk ? 'NUPTK ' + r.nuptk : '')}</div>` },
      { key: 'username', label: 'Username', render: r => r.username ? `<span class="mono">${esc(r.username)}</span>` : '<span class="badge yellow">Belum ada akun</span>' },
      { key: 'subjects', label: 'Mapel diampu', sortable: false, render: r => `<div class="chips">${r.subjects.map(s => `<span class="chip">${esc(s.code)}</span>`).join('') || '<span class="soft">—</span>'}</div>` },
      { key: 'homeroom', label: 'Wali kelas', sortValue: r => r.homeroom.join(','), render: r => esc(r.homeroom.join(', ') || '—') },
      { key: 'assignments', label: 'Tugas', cls: 'c' },
      { key: 'last_login_at', label: 'Login terakhir', render: r => r.last_login_at ? fmtDate(r.last_login_at, true) : '<span class="soft">—</span>' },
      { key: 'active', label: 'Status', render: r => r.active ? '<span class="badge green">Aktif</span>' : '<span class="badge gray">Nonaktif</span>' },
      { label: '', sortable: false, cls: 'actions', render: () => `<button class="btn btn-xs btn-icon" data-act="edit" title="Ubah">${icon('edit', 'icon-sm')}</button><button class="btn btn-xs btn-icon btn-danger" data-act="del" title="Hapus">${icon('trash', 'icon-sm')}</button>` }
    ],
    onAction: async (a, r) => {
      try {
        if (a === 'edit') edit(r);
        if (a === 'del') {
          if (!(await confirmDialog(`Hapus guru ${r.name} beserta akun login-nya?`, { danger: true }))) return;
          await del('/teachers/' + r.id); toast('Guru dihapus', 'success'); await reload();
        }
      } catch (e) { errorToast(e); }
    }
  });
  $('#add', el).onclick = () => edit(null);
  bindServerExcel(el, 'teachers', reload);
}

// ===================== KELAS =====================
export async function classesPage(el) {
  const teachers = await refs.teachers();
  let rows = await refs.classes();
  el.innerHTML = pageHead('Data Kelas', `Tahun pelajaran ${esc(App.semester.year_name)}`,
    `${excelButtons()}<button class="btn btn-primary" id="add">${icon('plus')}Tambah Kelas</button>`) + `<div class="card"><div class="card-body" id="tbl"></div></div>`;
  const reload = async () => { invalidate('classes'); rows = await refs.classes(); dt.setRows(rows); };
  const edit = r => formModal({
    title: r ? 'Ubah Kelas' : 'Tambah Kelas', values: r || { grade_level: 7, sort_order: 0 },
    fields: [
      { name: 'name', label: 'Nama kelas', required: true, placeholder: 'VII A' },
      { name: 'grade_level', label: 'Tingkat', type: 'select', required: true, options: [7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6].map(v => ({ value: v, label: 'Kelas ' + v })) },
      { name: 'report_label', label: 'Label kelas di rapor', placeholder: 'VII' },
      { name: 'sort_order', label: 'Urutan', type: 'number' },
      { name: 'homeroom_teacher_id', label: 'Wali kelas', type: 'select', placeholder: '— belum ada —', options: teachers.filter(t => t.active).map(t => ({ value: t.id, label: t.name })), full: true }
    ],
    onSubmit: async d => {
      d.grade_level = Number(d.grade_level);
      d.sort_order = Number(d.sort_order || 0);
      if (r) await put('/classes/' + r.id, d); else await post('/classes', { ...d, academic_year_id: App.semester.year_id });
      toast('Kelas disimpan', 'success'); invalidate('teachers'); await reload();
    }
  });
  const dt = new DataTable($('#tbl', el), {
    rows, searchKeys: ['name', 'homeroom_name'],
    filters: [{ key: 'grade_level', label: 'Tingkat', options: [...new Set(rows.map(r => r.grade_level))].map(v => ({ value: String(v), label: 'Kelas ' + v })), match: (r, v) => String(r.grade_level) === v }],
    columns: [
      { key: 'name', label: 'Kelas', render: r => `<b>${esc(r.name)}</b>` },
      { key: 'grade_level', label: 'Tingkat', cls: 'c' },
      { key: 'report_label', label: 'Label rapor' },
      { key: 'homeroom_name', label: 'Wali Kelas', render: r => esc(r.homeroom_name || '—') },
      { key: 'students', label: 'Siswa', cls: 'c' },
      { label: '', sortable: false, cls: 'actions', render: r => `<a class="btn btn-xs" href="#siswa">${icon('student', 'icon-sm')}</a><button class="btn btn-xs btn-icon" data-act="edit">${icon('edit', 'icon-sm')}</button><button class="btn btn-xs btn-icon btn-danger" data-act="del">${icon('trash', 'icon-sm')}</button>` }
    ],
    onAction: async (a, r) => {
      try {
        if (a === 'edit') edit(r);
        if (a === 'del') { if (!(await confirmDialog(`Hapus kelas ${r.name}?`, { danger: true }))) return; await del('/classes/' + r.id); toast('Kelas dihapus', 'success'); await reload(); }
      } catch (e) { errorToast(e); }
    }
  });
  $('#add', el).onclick = () => edit(null);
  bindServerExcel(el, 'classes', async () => { invalidate('teachers'); await reload(); });
}

// ===================== MATA PELAJARAN =====================
export async function subjectsPage(el) {
  let rows = await get('/subjects');
  el.innerHTML = pageHead('Mata Pelajaran', `KKTP kosong = memakai KKTP umum sekolah (${esc(App.settings.kktp_umum)})`,
    `${excelButtons()}<button class="btn btn-primary" id="add">${icon('plus')}Tambah Mapel</button>`) + `<div class="card"><div class="card-body" id="tbl"></div></div>`;
  const reload = async () => { invalidate('subjects'); rows = await get('/subjects'); dt.setRows(rows); };
  const edit = r => formModal({
    title: r ? 'Ubah Mata Pelajaran' : 'Tambah Mata Pelajaran', values: r || { group_name: 'A', active: 1, sort_order: rows.length + 1 },
    fields: [
      { name: 'code', label: 'Kode', required: true, placeholder: 'MTK' }, { name: 'name', label: 'Nama mata pelajaran', required: true },
      { name: 'group_name', label: 'Kelompok', help: 'A, B, Muatan Lokal, dst.' }, { name: 'kktp', label: 'KKTP khusus mapel', type: 'number', min: 0, max: 100, step: '0.01' },
      { name: 'sort_order', label: 'Urutan di rapor/leger', type: 'number' }, { name: 'active', label: 'Aktif', type: 'switch' }
    ],
    onSubmit: async d => {
      d.sort_order = Number(d.sort_order || 0);
      if (r) await put('/subjects/' + r.id, d); else await post('/subjects', d);
      toast('Mata pelajaran disimpan', 'success'); await reload();
    }
  });
  const dt = new DataTable($('#tbl', el), {
    rows, sort: { key: 'sort_order', dir: 'asc' }, searchKeys: ['code', 'name', 'group_name'],
    filters: [{ key: 'group_name', label: 'Kelompok', options: [...new Set(rows.map(r => r.group_name))].map(v => ({ value: v, label: v })) }],
    columns: [
      { key: 'sort_order', label: 'Urut', cls: 'c', width: '60px' }, { key: 'code', label: 'Kode', cls: 'mono' },
      { key: 'name', label: 'Nama Mata Pelajaran', render: r => `<b>${esc(r.name)}</b>` }, { key: 'group_name', label: 'Kelompok' },
      { key: 'kktp', label: 'KKTP', cls: 'c', render: r => r.kktp === null ? `<span class="soft">${esc(App.settings.kktp_umum)} (umum)</span>` : fmtNum(r.kktp) },
      { key: 'active', label: 'Status', render: r => r.active ? '<span class="badge green">Aktif</span>' : '<span class="badge gray">Nonaktif</span>' },
      { label: '', sortable: false, cls: 'actions', render: () => `<button class="btn btn-xs btn-icon" data-act="edit">${icon('edit', 'icon-sm')}</button><button class="btn btn-xs btn-icon btn-danger" data-act="del">${icon('trash', 'icon-sm')}</button>` }
    ],
    onAction: async (a, r) => {
      try {
        if (a === 'edit') edit(r);
        if (a === 'del') { if (!(await confirmDialog(`Hapus mapel ${r.name}?`, { danger: true }))) return; await del('/subjects/' + r.id); toast('Dihapus', 'success'); await reload(); }
      } catch (e) { errorToast(e); }
    }
  });
  $('#add', el).onclick = () => edit(null);
  bindServerExcel(el, 'subjects', reload);
}

// ===================== WALI KELAS =====================
const upk = v => String(v || '').trim().toUpperCase().replace(/\s+/g, ' ');
function teacherFinder(teachers) {
  return v => { const k = upk(v); if (!k) return null; return teachers.find(t => upk(t.name) === k || (t.nip && upk(t.nip) === k) || (t.username && upk(t.username) === k)) || teachers.find(t => upk(t.name).startsWith(k)) || null; };
}
function classFinder(classes) {
  return v => { const k = upk(v); return classes.find(c => upk(c.name) === k) || classes.find(c => upk(c.name).replace(/\s/g, '') === k.replace(/\s/g, '')) || null; };
}

export async function homeroomPage(el) {
  const [classes, teachers] = await Promise.all([refs.classes(), refs.teachers()]);
  el.innerHTML = pageHead('Wali Kelas', `Atur wali kelas untuk tahun pelajaran ${esc(App.semester.year_name)}. Wali kelas mengisi kehadiran, kokurikuler, ekskul, dan catatan rapor.`, excelButtons()) +
    `<div class="card"><div class="table-wrap" style="border:0"><table class="tbl"><thead><tr><th>Kelas</th><th>Tingkat</th><th>Siswa</th><th style="min-width:260px">Wali Kelas</th><th></th></tr></thead><tbody>
    ${classes.map(c => `<tr><td><b>${esc(c.name)}</b></td><td>${c.grade_level}</td><td>${c.students}</td><td><select data-c="${c.id}">${opt(teachers.filter(t => t.active), 'id', 'name', c.homeroom_teacher_id, '— belum ada —')}</select></td><td class="actions"><span class="save-ind" data-ind="${c.id}"></span></td></tr>`).join('') || '<tr><td colspan="5" class="center muted">Belum ada kelas</td></tr>'}
    </tbody></table></div></div>`;
  $$('select[data-c]', el).forEach(s => s.onchange = async () => {
    const ind = $(`[data-ind="${s.dataset.c}"]`, el);
    try { await put('/classes/' + s.dataset.c, { homeroom_teacher_id: s.value || null }); ind.className = 'save-ind ok'; ind.innerHTML = icon('checkCircle', 'icon-sm') + 'Tersimpan'; invalidate('classes', 'teachers'); }
    catch (e) { errorToast(e); ind.className = 'save-ind err'; ind.textContent = 'Gagal'; }
  });
  const tname = id => (teachers.find(t => t.id === id) || {}).name || '';
  const tnip = id => (teachers.find(t => t.id === id) || {}).nip || '';
  const headers = ['KELAS', 'TINGKAT', 'WALI KELAS'];
  bindExcel(el, {
    template: () => exportWorkbook('Template_Wali_Kelas.xlsx', [
      { name: 'Data', headers, rows: classes.map(c => [c.name, c.grade_level, tname(c.homeroom_teacher_id)]), widths: [12, 10, 40] },
      { name: 'Daftar Guru', headers: ['NAMA GURU', 'NIP', 'USERNAME'], rows: teachers.filter(t => t.active).map(t => [t.name, t.nip || '', t.username || '']), textCols: [1, 2], widths: [40, 22, 16] },
      { name: 'Petunjuk', headers: ['Petunjuk Pengisian'], rows: [['Isi kolom WALI KELAS dengan nama, NIP, atau username guru (lihat sheet Daftar Guru).'], ['Kosongkan WALI KELAS untuk menghapus wali kelas.'], ['Kelas harus sudah ada pada tahun pelajaran ' + App.semester.year_name + '.']], widths: [100] }
    ]),
    export: () => exportWorkbook(`Wali_Kelas_${App.semester.year_name.replace('/', '-')}.xlsx`, [{ name: 'Wali Kelas', title: 'DAFTAR WALI KELAS', subtitle: 'Tahun Pelajaran ' + App.semester.year_name, headers: ['KELAS', 'TINGKAT', 'JUMLAH SISWA', 'WALI KELAS', 'NIP'], rows: classes.map(c => [c.name, c.grade_level, c.students, tname(c.homeroom_teacher_id), tnip(c.homeroom_teacher_id)]), textCols: [4], widths: [12, 10, 14, 40, 22] }]),
    import: async () => {
      const f = await pickFile();
      if (!f) return;
      const { rows, missing } = await readRows(f, { class_name: ['kelas', 'namakelas'], teacher: ['walikelas', 'wali', 'guru', 'namaguru', 'nip'] });
      const fc = classFinder(classes), ft = teacherFinder(teachers);
      const items = rows.map(r => {
        const c = fc(r.class_name);
        if (!c) return { row: r._row, label: r.class_name, action: 'error', msg: 'Kelas tidak ditemukan' };
        const t = r.teacher ? ft(r.teacher) : null;
        if (r.teacher && !t) return { row: r._row, label: c.name, action: 'error', msg: `Guru "${r.teacher}" tidak ditemukan` };
        const tid = t ? t.id : null;
        if ((c.homeroom_teacher_id || null) === tid) return { row: r._row, label: c.name, action: 'skip', msg: 'Tidak berubah' };
        return { row: r._row, label: c.name, action: 'update', msg: `${tname(c.homeroom_teacher_id) || '(kosong)'} → ${t ? t.name : '(kosong)'}`, cid: c.id, tid };
      });
      clientPreview({ title: 'Pratinjau Impor Wali Kelas', fileName: f.name, items, missing, onApply: async go => {
        for (const x of go) await put('/classes/' + x.cid, { homeroom_teacher_id: x.tid });
        toast(`${go.length} wali kelas diperbarui`, 'success'); invalidate('classes', 'teachers'); App.refresh();
      } });
    }
  });
}

// ===================== PEMBAGIAN TUGAS =====================
export async function assignmentsPage(el) {
  const [classes, subjects, teachers] = await Promise.all([refs.classes(), refs.subjects(), refs.teachers()]);
  let asg = await get('/assignments' + qs({ semester_id: App.semester.id }));
  const act = subjects.filter(s => s.active);
  const tActive = teachers.filter(t => t.active);
  const key = (s, c) => s + '|' + c;
  const map = new Map(asg.map(a => [key(a.subject_id, a.class_id), a.teacher_id]));
  const changed = new Map();
  el.innerHTML = pageHead('Pembagian Tugas Mengajar', `${esc(App.semLabel())} · Satu guru per mapel per kelas. Guru dapat mengampu banyak kelas & mapel.`,
    `<button class="btn" id="copy">${icon('copy')}Salin dari semester lain</button>${excelButtons()}<button class="btn btn-primary" id="save" disabled>${icon('save')}Simpan Perubahan</button>`) +
    `<div class="tabs"><div class="tab active" data-v="matrix">${icon('table', 'icon-sm')}Matriks Kelas × Mapel</div><div class="tab" data-v="list">${icon('users', 'icon-sm')}Per Guru</div></div><div id="view"></div>`;
  const tOpts = sel => `<option value="">—</option>` + tActive.map(t => `<option value="${t.id}"${t.id === sel ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
  const matrix = () => `<div class="card"><div class="card-body"><div class="toolbar"><div class="field" style="min-width:220px"><label>Isi cepat: guru untuk satu mapel di semua kelas</label><div class="flex gap-1"><select id="q-s">${opt(act, 'id', 'name')}</select><select id="q-t">${tOpts('')}</select><button class="btn" id="q-go">Terapkan</button></div></div></div>
    <div class="table-wrap" style="max-height:65vh"><table class="tbl tbl-compact"><thead><tr><th style="position:sticky;left:0;z-index:3">Mata Pelajaran</th>${classes.map(c => `<th>${esc(c.name)}</th>`).join('')}</tr></thead><tbody>
    ${act.map(s => `<tr><td style="position:sticky;left:0;background:var(--surface);z-index:1"><b>${esc(s.code)}</b> <span class="muted">${esc(s.name)}</span></td>${classes.map(c => `<td><select class="input-sm" data-s="${s.id}" data-c="${c.id}" style="min-width:150px">${tOpts(changed.has(key(s.id, c.id)) ? changed.get(key(s.id, c.id)) : map.get(key(s.id, c.id)))}</select></td>`).join('')}</tr>`).join('')}
    </tbody></table></div></div></div>`;
  const list = () => {
    const byT = new Map();
    asg.forEach(a => { if (!byT.has(a.teacher_id)) byT.set(a.teacher_id, { name: a.teacher_name, items: [] }); byT.get(a.teacher_id).items.push(a); });
    return `<div class="grid grid-2">${[...byT.values()].sort((a, b) => a.name.localeCompare(b.name)).map(t => `<div class="card"><div class="card-head"><h3>${icon('teacher')} ${esc(t.name)}</h3><span class="badge navy">${t.items.length} tugas</span></div><div class="card-body"><div class="chips">${t.items.map(a => `<span class="chip">${esc(a.subject_code)} · ${esc(a.class_name)}</span>`).join('')}</div></div></div>`).join('') || '<div class="card card-body">Belum ada pembagian tugas.</div>'}</div>`;
  };
  let view = 'matrix';
  const render = () => {
    $('#view', el).innerHTML = view === 'matrix' ? matrix() : list();
    if (view !== 'matrix') return;
    $$('select[data-s]', el).forEach(s => s.onchange = () => {
      const k = key(s.dataset.s, s.dataset.c);
      if ((map.get(k) || '') === s.value) changed.delete(k); else changed.set(k, s.value);
      s.style.background = changed.has(k) ? '#fff8e1' : '';
      $('#save', el).disabled = !changed.size;
    });
    $('#q-go', el).onclick = () => {
      const sid = $('#q-s', el).value, tid = $('#q-t', el).value;
      $$(`select[data-s="${sid}"]`, el).forEach(s => { s.value = tid; s.dispatchEvent(new Event('change')); });
    };
  };
  $$('.tab', el).forEach(t => t.onclick = () => { $$('.tab', el).forEach(x => x.classList.remove('active')); t.classList.add('active'); view = t.dataset.v; render(); });
  render();
  $('#save', el).onclick = e => busy(e.currentTarget, async () => {
    try {
      const items = [...changed].map(([k, t]) => { const [subject_id, class_id] = k.split('|'); return { subject_id, class_id, teacher_id: t || null }; });
      await put('/assignments', { semester_id: App.semester.id, items });
      toast(`${items.length} perubahan tugas disimpan`, 'success');
      invalidate('assignments', 'teachers');
      asg = await get('/assignments' + qs({ semester_id: App.semester.id }));
      map.clear(); asg.forEach(a => map.set(key(a.subject_id, a.class_id), a.teacher_id));
      changed.clear(); $('#save', el).disabled = true; render();
    } catch (er) { errorToast(er); }
  });
  bindServerExcel(el, 'assignments', async () => { invalidate('assignments', 'teachers'); App.refresh(); });
  $('#copy', el).onclick = () => openModal({
    title: 'Salin Pembagian Tugas', size: 'sm',
    body: `<div class="field"><label>Salin dari semester</label><select id="cf">${App.semesters.filter(s => s.id !== App.semester.id).map(s => `<option value="${s.id}">${esc(App.semLabel(s))}</option>`).join('')}</select><span class="help">Ke: ${esc(App.semLabel())}. Kelas dicocokkan berdasarkan nama bila berbeda tahun. Tugas yang sudah ada tidak ditimpa.</span></div>`,
    buttons: [{ label: 'Batal' }, { label: 'Salin', class: 'btn-primary', onClick: async m => { const r = await post('/assignments/copy', { from_semester_id: $('#cf', m.body).value, to_semester_id: App.semester.id }); toast(`${r.copied} tugas disalin${r.skipped ? `, ${r.skipped} dilewati` : ''}`, 'success'); invalidate('assignments'); App.refresh(); } }]
  });
}

// ===================== EKSTRAKURIKULER =====================
export async function ekskulPage(el) {
  let rows = await get('/extracurriculars');
  el.innerHTML = pageHead('Ekstrakurikuler', 'Daftar ekstrakurikuler yang dinilai di rapor.', `${excelButtons()}<button class="btn btn-primary" id="add">${icon('plus')}Tambah</button>`) + `<div class="card"><div class="card-body" id="tbl"></div></div>`;
  const reload = async () => { invalidate('ekskul'); rows = await get('/extracurriculars'); dt.setRows(rows); };
  const edit = r => formModal({
    title: r ? 'Ubah Ekstrakurikuler' : 'Tambah Ekstrakurikuler', values: r || { active: 1, sort_order: rows.length },
    fields: [{ name: 'name', label: 'Nama', required: true }, { name: 'sort_order', label: 'Urutan', type: 'number' }, { name: 'description', label: 'Keterangan', type: 'textarea', full: true }, { name: 'active', label: 'Aktif', type: 'switch' }],
    onSubmit: async d => { d.sort_order = Number(d.sort_order || 0); if (r) await put('/extracurriculars/' + r.id, d); else await post('/extracurriculars', d); toast('Disimpan', 'success'); await reload(); }
  });
  const dt = new DataTable($('#tbl', el), {
    rows, columns: [
      { key: 'sort_order', label: 'Urut', cls: 'c', width: '60px' }, { key: 'name', label: 'Nama', render: r => `<b>${esc(r.name)}</b>` }, { key: 'description', label: 'Keterangan' },
      { key: 'active', label: 'Status', render: r => r.active ? '<span class="badge green">Aktif</span>' : '<span class="badge gray">Nonaktif</span>' },
      { label: '', sortable: false, cls: 'actions', render: () => `<button class="btn btn-xs btn-icon" data-act="edit">${icon('edit', 'icon-sm')}</button><button class="btn btn-xs btn-icon btn-danger" data-act="del">${icon('trash', 'icon-sm')}</button>` }
    ],
    onAction: async (a, r) => { try { if (a === 'edit') edit(r); if (a === 'del') { if (!(await confirmDialog('Hapus ' + r.name + '?', { danger: true }))) return; await del('/extracurriculars/' + r.id); await reload(); } } catch (e) { errorToast(e); } }
  });
  $('#add', el).onclick = () => edit(null);
  const headers = ['NAMA EKSKUL', 'URUTAN', 'KETERANGAN', 'AKTIF'];
  const toRow = e => [e.name, e.sort_order ?? '', e.description || '', e.active ? 'Y' : 'N'];
  bindExcel(el, {
    template: () => exportWorkbook('Template_Ekstrakurikuler.xlsx', [
      { name: 'Data', headers, rows: rows.length ? rows.map(toRow) : [['Pramuka', 1, 'Wajib kelas VII', 'Y']], widths: [28, 10, 40, 8] },
      { name: 'Petunjuk', headers: ['Petunjuk Pengisian'], rows: [['NAMA EKSKUL wajib diisi; ekskul dicocokkan berdasarkan nama (data yang sudah ada diperbarui).'], ['AKTIF diisi Y atau N (kosong = Y).'], ['URUTAN menentukan urutan tampil di rapor.']], widths: [100] }
    ]),
    export: () => exportWorkbook('Ekstrakurikuler.xlsx', [{ name: 'Ekskul', title: 'DAFTAR EKSTRAKURIKULER', headers, rows: rows.map(toRow), widths: [28, 10, 40, 8] }]),
    import: async () => {
      const f = await pickFile();
      if (!f) return;
      const { rows: data, missing } = await readRows(f, { name: ['namaekskul', 'nama', 'ekskul', 'ekstrakurikuler'], sort_order: ['urutan', 'urut', 'no'], description: ['keterangan', 'deskripsi'], active: ['aktif', 'status'] });
      const seen = new Set();
      const items = data.map(r => {
        if (!r.name) return { row: r._row, label: '', action: 'error', msg: 'Nama ekskul kosong' };
        const k = r.name.toUpperCase();
        if (seen.has(k)) return { row: r._row, label: r.name, action: 'error', msg: 'Nama ganda di dalam file' };
        seen.add(k);
        const ex = rows.find(e => e.name.toUpperCase() === k);
        const v = { name: r.name, sort_order: r.sort_order !== undefined && r.sort_order !== '' ? Number(r.sort_order) || 0 : (ex ? ex.sort_order : rows.length + seen.size), description: r.description !== undefined ? r.description : (ex ? ex.description || '' : ''), active: r.active === undefined || r.active === '' ? (ex ? ex.active : 1) : (/^(y|ya|1|aktif|true)$/i.test(r.active) ? 1 : 0) };
        if (ex && ex.sort_order === v.sort_order && (ex.description || '') === v.description && Number(ex.active) === v.active) return { row: r._row, label: r.name, action: 'skip', msg: 'Tidak berubah' };
        return { row: r._row, label: r.name, action: ex ? 'update' : 'new', msg: v.active ? '' : 'Nonaktif', id: ex && ex.id, v };
      });
      clientPreview({ title: 'Pratinjau Impor Ekstrakurikuler', fileName: f.name, items, missing, onApply: async go => {
        for (const x of go) { if (x.id) await put('/extracurriculars/' + x.id, x.v); else await post('/extracurriculars', x.v); }
        toast(`${go.length} ekstrakurikuler disimpan`, 'success'); await reload();
      } });
    }
  });
}

// ===================== BANK DESKRIPSI =====================
// Kolom: Mata Pelajaran · Kelas (tingkat) · Semester · Jenis (Dikuasai / Ditingkatkan) · Deskripsi
export const TERM_LABEL = { Semua: 'Semua', 1: 'Ganjil', 2: 'Genap' };
export const KIND_LABEL_BANK = { '': 'Keduanya', dikuasai: 'Dikuasai', ditingkatkan: 'Ditingkatkan' };
const ROM = { XII: 12, XI: 11, X: 10, IX: 9, VIII: 8, VII: 7, VI: 6, V: 5, IV: 4, III: 3, II: 2, I: 1 };
export function normGrade(v) {
  const s = String(v ?? '').trim().toUpperCase().replace(/^KELAS\s*/, '');
  if (!s || /^(SEMUA|ALL|-|\*)$/.test(s)) return 'Semua';
  const m = s.match(/^(\d{1,2})/);
  if (m) return String(Number(m[1]));
  const r = s.match(/^(XII|XI|IX|X|VIII|VII|VI|IV|V|III|II|I)\b/);
  if (r) return String(ROM[r[1]]);
  throw new Error(`Kelas "${v}" tidak dikenali (isi 7, 8, 9, VII, VIII, IX, atau Semua)`);
}
export function normTerm(v) {
  const s = String(v ?? '').trim().toUpperCase();
  if (!s || /^(SEMUA|ALL|-|\*)$/.test(s)) return 'Semua';
  if (/^(1|I)$/.test(s) || s.includes('GANJIL') || /SEMESTER\s*(1|I)$/.test(s)) return '1';
  if (/^(2|II)$/.test(s) || s.includes('GENAP') || /SEMESTER\s*(2|II)$/.test(s)) return '2';
  throw new Error(`Semester "${v}" tidak dikenali (isi Ganjil, Genap, 1, 2, atau Semua)`);
}
export function normKind(v) {
  const s = String(v ?? '').trim().toLowerCase().replace(/[^a-z]/g, '');
  if (!s || ['semua', 'keduanya', 'umum'].includes(s)) return '';
  if (s.includes('kuasa') || ['d', 'kuat', 'baik'].includes(s)) return 'dikuasai';
  if (s.includes('tingkat') || s.includes('perlu') || ['t', 'lemah'].includes(s)) return 'ditingkatkan';
  throw new Error(`Jenis "${v}" tidak dikenali (isi Dikuasai, Ditingkatkan, atau kosong)`);
}

export async function bankPage(el, params, { forGuru = false, subjectsList = null } = {}) {
  const subjects = subjectsList || await refs.subjects();
  let rows = await get('/description-bank');
  el.innerHTML = pageHead('Bank Deskripsi Capaian', 'Kalimat capaian per mapel, kelas & semester. Deskripsi berjenis <b>Dikuasai</b> & <b>Ditingkatkan</b> otomatis terisi sebagai deskripsi rapor siswa yang belum diisi guru, dan guru tetap dapat mengubahnya.',
    `${excelButtons()}<button class="btn btn-primary" id="add">${icon('plus')}Tambah Deskripsi</button>`) + `<div class="card"><div class="card-body" id="tbl"></div></div>`;
  const reload = async () => { rows = await get('/description-bank'); dt.setRows(rows); };
  const levels = ['Semua', '7', '8', '9'].map(v => ({ value: v, label: v === 'Semua' ? 'Semua kelas' : 'Kelas ' + v }));
  const terms = ['Semua', '1', '2'].map(v => ({ value: v, label: v === 'Semua' ? 'Semua semester' : TERM_LABEL[v] }));
  const kinds = [['', 'Keduanya (bisa dipilih untuk dua-duanya)'], ['dikuasai', 'Dikuasai (paling dikuasai)'], ['ditingkatkan', 'Ditingkatkan (perlu ditingkatkan)']].map(([value, label]) => ({ value, label }));
  const subjOpts = subjects.map(s => ({ value: s.id, label: s.name }));
  const fields = (multi) => [
    { name: 'subject_id', label: 'Mata pelajaran', type: 'select', required: true, options: subjOpts, full: true },
    { name: 'grade_level', label: 'Kelas (tingkat)', type: 'select', options: levels },
    { name: 'term', label: 'Semester', type: 'select', options: terms },
    { name: 'kind', label: 'Jenis', type: 'select', options: kinds, full: true },
    { name: 'text', label: multi ? 'Teks deskripsi (satu baris = satu deskripsi)' : 'Teks deskripsi', type: 'textarea', rows: multi ? 6 : 3, full: true, required: true }
  ];
  const kindBadge = k => k === 'dikuasai' ? '<span class="badge green">Dikuasai</span>' : k === 'ditingkatkan' ? '<span class="badge yellow">Ditingkatkan</span>' : '<span class="badge gray">Keduanya</span>';
  const dt = new DataTable($('#tbl', el), {
    rows, selectable: true, pageSize: 50, searchKeys: ['text', 'subject_name', 'subject_code'],
    filters: [
      { key: 'subject_id', label: 'Mapel', options: subjOpts },
      { key: 'grade_level', label: 'Kelas', options: levels },
      { key: 'term', label: 'Semester', options: terms },
      { key: 'kind', label: 'Jenis', options: [{ value: 'dikuasai', label: 'Dikuasai' }, { value: 'ditingkatkan', label: 'Ditingkatkan' }, { value: '__both', label: 'Keduanya' }], match: (r, v) => (v === '__both' ? !r.kind : r.kind === v) }
    ],
    toolbar: `<button class="btn btn-sm btn-danger" data-bulk="del" disabled>${icon('trash', 'icon-sm')}Hapus terpilih</button>`,
    columns: [
      { key: 'subject_name', label: 'Mapel', render: r => `<span class="chip" title="${esc(r.subject_name || '')}">${esc(r.subject_code || r.subject_name || '')}</span>` },
      { key: 'grade_level', label: 'Kelas', cls: 'c' },
      { key: 'term', label: 'Semester', render: r => esc(TERM_LABEL[r.term] || r.term) },
      { key: 'kind', label: 'Jenis', render: r => kindBadge(r.kind) },
      { key: 'text', label: 'Teks Deskripsi', render: r => esc(r.text) },
      { key: 'created_by', label: 'Dibuat oleh', render: r => `<span class="muted">${esc(r.created_by || '')}</span>` },
      { label: '', sortable: false, cls: 'actions', render: () => `<button class="btn btn-xs btn-icon" data-act="edit">${icon('edit', 'icon-sm')}</button><button class="btn btn-xs btn-icon btn-danger" data-act="del">${icon('trash', 'icon-sm')}</button>` }
    ],
    onSelect: ids => { const b = $('[data-bulk="del"]', el); if (b) b.disabled = !ids.length; },
    onAction: async (a, r) => {
      try {
        if (a === 'edit') formModal({
          title: 'Ubah Deskripsi', values: r, fields: fields(false),
          onSubmit: async d => { await post('/description-bank', { ...d, id: r.id }); toast('Disimpan', 'success'); await reload(); }
        });
        if (a === 'del') { if (!(await confirmDialog('Hapus deskripsi ini?', { danger: true }))) return; await del('/description-bank/' + r.id); await reload(); }
      } catch (e) { errorToast(e); }
    }
  });
  $('[data-bulk="del"]', el).onclick = async e => {
    const ids = [...dt.selected];
    if (!ids.length || !(await confirmDialog(`Hapus ${ids.length} deskripsi terpilih?`, { danger: true }))) return;
    await busy(e.currentTarget, async () => {
      try { for (const id of ids) await del('/description-bank/' + id); toast(`${ids.length} deskripsi dihapus`, 'success'); dt.clearSelection(); await reload(); } catch (er) { errorToast(er); await reload(); }
    });
  };
  $('#add', el).onclick = () => formModal({
    title: 'Tambah Deskripsi (bisa banyak sekaligus)', size: 'lg', fields: fields(true),
    values: { subject_id: dt.fv.subject_id || '', grade_level: dt.fv.grade_level || 'Semua', term: dt.fv.term || 'Semua', kind: ['dikuasai', 'ditingkatkan'].includes(dt.fv.kind) ? dt.fv.kind : '' },
    onSubmit: async d => {
      const items = d.text.split(/\r?\n/).map(t => t.trim()).filter(Boolean).map(text => ({ subject_id: d.subject_id, grade_level: d.grade_level, term: d.term, kind: d.kind, text }));
      await post('/description-bank', { items }); toast(`${items.length} deskripsi ditambahkan`, 'success'); await reload();
    }
  });

  // ---- Excel ----
  const HEAD = ['MATA PELAJARAN', 'KELAS', 'SEMESTER', 'JENIS', 'DESKRIPSI'];
  const toRow = r => [r.subject_name || r.subject_code || '', r.grade_level, TERM_LABEL[r.term] || r.term, KIND_LABEL_BANK[r.kind || ''] || '', r.text];
  const notes = [
    'MATA PELAJARAN: nama atau kode mapel (lihat sheet "Daftar Mapel").',
    'KELAS: 7, 8, 9 (atau VII, VIII, IX). Isi "Semua" bila berlaku untuk semua kelas.',
    'SEMESTER: Ganjil, Genap, atau Semua.',
    'JENIS: "Dikuasai" (kompetensi paling dikuasai), "Ditingkatkan" (perlu ditingkatkan), atau kosong bila bisa keduanya.',
    'DESKRIPSI: satu baris = satu kalimat capaian (maks. 500 karakter), tanpa nama siswa.',
    'Deskripsi rapor siswa yang belum diisi guru otomatis memakai baris PERTAMA berjenis Dikuasai dan baris PERTAMA berjenis Ditingkatkan yang cocok dengan mapel, kelas & semester (yang paling spesifik didahulukan).',
    'Kolom ID (hanya ada di file ekspor) jangan diubah: baris ber-ID memperbarui deskripsi lama, baris tanpa ID ditambahkan sebagai deskripsi baru.',
    'Deskripsi yang sama persis dengan yang sudah ada otomatis dilewati.'
  ];
  const mapSheet = () => ({ name: 'Daftar Mapel', headers: ['KODE', 'NAMA MATA PELAJARAN'], rows: subjects.map(s => [s.code || '', s.name]), widths: [12, 40] });
  const findSubject = v => {
    const k = String(v || '').trim().toUpperCase();
    return k ? subjects.find(s => String(s.code || '').toUpperCase() === k || s.name.toUpperCase() === k) || subjects.find(s => s.name.toUpperCase().replace(/[^A-Z0-9]/g, '') === k.replace(/[^A-Z0-9]/g, '')) : null;
  };
  bindExcel(el, {
    template: async () => {
      const s0 = subjects.find(s => s.id === dt.fv.subject_id) || subjects[0] || { name: 'Matematika' };
      await exportWorkbook(`Template_Bank_Deskripsi${forGuru ? '_Guru' : ''}.xlsx`, [
        { name: 'Data', headers: HEAD, rows: [[s0.name, '7', 'Ganjil', 'Dikuasai', 'Menyelesaikan operasi bilangan bulat dan pecahan'], [s0.name, '7', 'Ganjil', 'Ditingkatkan', 'Menyelesaikan soal cerita perbandingan'], [s0.name, 'Semua', 'Semua', '', 'Bekerja sama dalam kelompok saat memecahkan masalah']], widths: [30, 9, 11, 14, 80] },
        mapSheet(),
        { name: 'Petunjuk', headers: ['Petunjuk Pengisian'], rows: notes.map(n => [n]), widths: [120] }
      ]);
      toast('Template diunduh', 'success');
    },
    export: async () => {
      const list = dt.filtered();
      await exportWorkbook(`Bank_Deskripsi${forGuru ? '_' + (App.user.full_name || '').split(',')[0].replace(/[^\w]+/g, '_') : ''}.xlsx`, [
        { name: 'Data', title: 'BANK DESKRIPSI CAPAIAN', subtitle: `${App.settings.nama_sekolah || ''} · ${list.length} deskripsi`, headers: [...HEAD, 'ID'], rows: list.map(r => [...toRow(r), r.id]), widths: [30, 9, 11, 14, 80, 38], wrap: true },
        mapSheet(),
        { name: 'Petunjuk', headers: ['Petunjuk Pengisian'], rows: notes.map(n => [n]), widths: [120] }
      ]);
    },
    import: async () => {
      const f = await pickFile();
      if (!f) return;
      const { rows: data, missing } = await readRows(f, { subject: ['matapelajaran', 'mapel', 'kodemapel', 'namamapel'], grade_level: ['kelas', 'tingkat', 'kelastingkat'], term: ['semester', 'smt'], kind: ['jenis', 'jenisdeskripsi', 'tipe'], text: ['deskripsi', 'teks', 'teksdeskripsi', 'capaian', 'kalimat'], id: ['id'] });
      if (missing.includes('subject') || missing.includes('text')) throw new Error('Kolom MATA PELAJARAN dan DESKRIPSI wajib ada. Gunakan template yang disediakan.');
      const byId = new Map(rows.map(r => [r.id, r]));
      const sig = r => [r.subject_id, r.grade_level, r.term, r.kind || '', String(r.text).trim().toLowerCase()].join('|');
      const have = new Set(rows.map(sig)), seen = new Set();
      const items = data.map(r => {
        const out = { row: r._row, label: (r.text || '').slice(0, 90) };
        try {
          const sb = findSubject(r.subject);
          if (!sb) throw new Error(`Mapel "${r.subject}" tidak ditemukan${forGuru ? ' / bukan mapel yang Anda ampu' : ''}`);
          const text = String(r.text || '').trim();
          if (!text) throw new Error('Deskripsi kosong');
          if (text.length > 500) throw new Error('Deskripsi lebih dari 500 karakter');
          const v = { subject_id: sb.id, grade_level: normGrade(r.grade_level), term: normTerm(r.term), kind: normKind(r.kind), text };
          out.label = `${sb.code || sb.name} · ${v.grade_level} · ${TERM_LABEL[v.term]} · ${KIND_LABEL_BANK[v.kind]} — ${text.slice(0, 70)}`;
          const k = sig(v);
          if (seen.has(k)) return { ...out, action: 'skip', msg: 'Ganda di dalam file' };
          seen.add(k);
          const old = r.id ? byId.get(r.id) : null;
          if (old) {
            if (sig(old) === k) return { ...out, action: 'skip', msg: 'Tidak berubah' };
            return { ...out, action: 'update', msg: 'Memperbarui deskripsi lama', v: { ...v, id: old.id } };
          }
          if (have.has(k)) return { ...out, action: 'skip', msg: 'Sudah ada di bank' };
          return { ...out, action: 'new', v };
        } catch (er) { return { ...out, action: 'error', msg: er.message }; }
      });
      clientPreview({ title: 'Pratinjau Impor Bank Deskripsi', fileName: f.name, items, missing: missing.filter(m => m !== 'id'), onApply: async go => {
        const list = go.map(x => x.v);
        for (let i = 0; i < list.length; i += 200) await post('/description-bank', { items: list.slice(i, i + 200) }, { timeout: 180000 });
        toast(`${go.filter(x => x.action === 'new').length} deskripsi ditambahkan, ${go.filter(x => x.action === 'update').length} diperbarui`, 'success');
        await reload();
      } });
    }
  });
}

// ===================== PENGGUNA =====================
export async function usersPage(el) {
  let rows = await get('/users');
  el.innerHTML = pageHead('Pengguna', 'Akun admin dikelola di sini. Akun guru dikelola melalui menu Data Guru.',
    `<button class="btn" id="pw">${icon('key')}Ganti password saya</button><button class="btn btn-primary" id="add">${icon('plus')}Tambah Admin</button>`) + `<div class="card"><div class="card-body" id="tbl"></div></div>`;
  const reload = async () => { rows = await get('/users'); dt.setRows(rows); };
  const dt = new DataTable($('#tbl', el), {
    rows, searchKeys: ['username', 'full_name'],
    filters: [{ key: 'role', label: 'Peran', options: [{ value: 'admin', label: 'Admin' }, { value: 'guru', label: 'Guru' }] }],
    columns: [
      { key: 'full_name', label: 'Nama', render: r => `<b>${esc(r.full_name)}</b>${r.id === App.user.id ? ' <span class="badge gold">Anda</span>' : ''}` },
      { key: 'username', label: 'Username', cls: 'mono' },
      { key: 'role', label: 'Peran', render: r => `<span class="badge ${r.role === 'admin' ? 'navy' : 'blue'}">${r.role === 'admin' ? 'Admin' : 'Guru'}</span>` },
      { key: 'last_login_at', label: 'Login terakhir', render: r => r.last_login_at ? fmtDate(r.last_login_at, true) : '<span class="soft">belum pernah</span>' },
      { key: 'must_change_password', label: 'Password', render: r => r.must_change_password ? '<span class="badge yellow">Wajib ganti</span>' : '<span class="badge green">OK</span>' },
      { key: 'active', label: 'Status', render: r => r.active ? '<span class="badge green">Aktif</span>' : '<span class="badge gray">Nonaktif</span>' },
      { label: '', sortable: false, cls: 'actions', render: r => `<button class="btn btn-xs" data-act="reset">${icon('key', 'icon-sm')}Reset</button><button class="btn btn-xs btn-icon" data-act="toggle" title="Aktif/nonaktif">${icon(r.active ? 'lock' : 'unlock', 'icon-sm')}</button>${r.role === 'admin' ? `<button class="btn btn-xs btn-icon btn-danger" data-act="del">${icon('trash', 'icon-sm')}</button>` : ''}` }
    ],
    onAction: async (a, r) => {
      try {
        if (a === 'reset') formModal({
          title: 'Reset Password: ' + r.username, fields: [{ name: 'password', label: 'Password baru', type: 'password', required: true, help: 'Pengguna wajib menggantinya saat login berikutnya.', autocomplete: 'new-password' }],
          onSubmit: async d => { await put('/users/' + r.id, d); toast('Password direset', 'success'); await reload(); }
        });
        if (a === 'toggle') { await put('/users/' + r.id, { active: r.active ? 0 : 1 }); toast(r.active ? 'Akun dinonaktifkan' : 'Akun diaktifkan', 'success'); await reload(); }
        if (a === 'del') { if (!(await confirmDialog('Hapus akun ' + r.username + '?', { danger: true }))) return; await del('/users/' + r.id); await reload(); }
      } catch (e) { errorToast(e); }
    }
  });
  $('#add', el).onclick = () => formModal({
    title: 'Tambah Admin', fields: [{ name: 'full_name', label: 'Nama lengkap', required: true }, { name: 'username', label: 'Username', required: true }, { name: 'password', label: 'Password awal', type: 'password', required: true, help: 'Min. 8 karakter, huruf & angka', autocomplete: 'new-password' }],
    onSubmit: async d => { await post('/users', d); toast('Admin ditambahkan', 'success'); await reload(); }
  });
  $('#pw', el).onclick = () => import('../app.js').then(m => m.changePassword(false));
}
