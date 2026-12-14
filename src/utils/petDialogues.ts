import type { ActivityItem, PetCharacterId, PetRoastLevel, TodoItem } from '../types';
import type { PetMood } from '../components/PetCharacter';
import { todayISO } from './date';

export interface PetWorkContext {
  todos: TodoItem[];
  activities: ActivityItem[];
  todayEvidenceCount: number;
  character: PetCharacterId;
  roastLevel: PetRoastLevel;
}

export interface PetReaction {
  mood: PetMood;
  message: string;
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function truncate(s: string, max = 34): string {
  const clean = s.trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export function evaluateWorkComment(ctx: PetWorkContext): PetReaction {
  const today = todayISO();
  const hour = new Date().getHours();

  const activeTodos = ctx.todos.filter((t) => !t.completed);
  const highTodos = activeTodos.filter((t) => t.priority === 'high');
  const todayActs = ctx.activities.filter((a) => a.date === today);
  const lvl = ctx.roastLevel;

  // 1. High priority pile-up (>= 2 high priority tasks)
  if (highTodos.length >= 2) {
    const sample = truncate(highTodos[0].title);
    const pool: Record<PetRoastLevel, string[]> = {
      polite: [
        `Semangat! Ada ${highTodos.length} tugas prioritas tinggi, termasuk "${sample}". Yuk dicicil pelan-pelan.`,
        `Pengingat ramah: ${highTodos.length} tugas prioritas tinggi masih menunggu diselesaikan hari ini.`,
      ],
      chill: [
        `Bos, ada ${highTodos.length} tugas merah tuh! "${sample}" udah melotot minta dikerjain.`,
        `Waduh, ${highTodos.length} prioritas tinggi ngantri. Yuk beresin "${sample}" dulu sebelum makin numpuk!`,
      ],
      savage: [
        `Halo Bos, itu ${highTodos.length} tugas prioritas tinggi mau ditunggu sampai jadi fosil? "${sample}" dulu gih!`,
        `Ngeliat ${highTodos.length} tugas prioritas tinggi numpuk begini, aku yang cuma hewan desktop aja ikutan keringat dingin.`,
        `Scroll apa lagi sih? "${sample}" masih merah menyala tuh, bukan buat hiasan!`,
      ],
      orator: [
        `HEYY ANTEK-ANTEK ASING!! MANA "${sample}" KOK BELUM DIKERJAIN?! Ada ${highTodos.length} tugas merah menumpuk!!`,
        `SAYA AKAN LAWAN!! Masa ${highTodos.length} agenda prioritas tinggi dibiarkan mangkrak?! Ini jelas darurat kerja!`,
        `SAUDARA-SAUDARA! "${sample}" sudah masuk status siaga satu! Jangan sampai dibentuk pansus gara-gara telat!`,
      ],
    };
    return { mood: highTodos.length >= 3 ? 'panic' : 'judging', message: pick(pool[lvl]) };
  }

  // 2. Afternoon (>= 14:00) and NO calendar activity logged today
  if (hour >= 14 && todayActs.length === 0) {
    const pool: Record<PetRoastLevel, string[]> = {
      polite: [
        `Sudah sore nih, jangan lupa catat kegiatan hari ini di Kalender Kinerja ya!`,
        `Pengingat: log kegiatan hari ini masih kosong. Yuk dicatat mumpung masih ingat.`,
      ],
      chill: [
        `Udah jam ${hour}:00 nih, Kalender Kinerja hari ini masih kosong melompong lho!`,
        `Catat kegiatan hari ini yuk, biar akhir bulan nggak garuk-garuk kepala inget kerjaan.`,
      ],
      savage: [
        `Udah sore tapi log kinerja hari ini masih nol besar. Nanti pas akhir bulan bengong ngarang bebas deh!`,
        `Kerja seharian tapi nggak dicatat di kalender? Nanti dikira gabut lho, buruan catat!`,
      ],
      orator: [
        `HEYY ANTEK-ANTEK ASING!! MANA KERJAANNYA KOK BELOM DICATET DI KALENDER?! Udah jam ${hour}:00 lho!!`,
        `SAYA AKAN LAWAN!! Masa udah sore laporan kinerja masih kosong melompong?! Ini bukan transparansi publik!`,
        `INTERUPSI PIMPINAN!! Kalender kinerja hari ini masih nol! Mau akhir bulan rapat darurat ngarang laporan?!`,
      ],
    };
    return { mood: 'judging', message: pick(pool[lvl]) };
  }

  // 3. Activities logged today, but ZERO evidence files
  if (todayActs.length > 0 && ctx.todayEvidenceCount === 0) {
    const pool: Record<PetRoastLevel, string[]> = {
      polite: [
        `Sudah ada ${todayActs.length} kegiatan hari ini! Jangan lupa tambahkan bukti dukungnya ya (Ctrl+V screenshot).`,
        `Kalender hari ini sudah terisi, tinggal lengkapi file bukti dukungnya biar makin rapi.`,
      ],
      chill: [
        `Kegiatannya udah dicatat, tapi bukti dukungnya masih 0 nih. Tekan Ctrl+V buat tempel screenshot!`,
        `Jangan lupa bukti dukungnya ya Bos — no pic = hoax kata laporan kinerja.`,
      ],
      savage: [
        `Catatannya panjang lebar, tapi bukti dukungnya kosong? Emang mau laporan pakai kekuatan imajinasi?`,
        `Bukti dukung hari ini masih 0! Tinggal Win+Shift+S lalu Ctrl+V di kalender, gampang banget padahal.`,
      ],
      orator: [
        `HEH!! Catatan panjang lebar tapi bukti dukungnya 0?! Jangan sampai terindikasi PROYEK FIKTIF lho!!`,
        `MANA BUKTI DUKUNGNYA?! Nanti pas audit kinerja ditanya lampiran malah bilang "percaya aja sama saya"?!`,
        `SAYA AKAN LAWAN laporan tanpa lampiran! Tekan Ctrl+V buat tempel screenshot sekarang demi akuntabilitas!`,
      ],
    };
    return { mood: 'judging', message: pick(pool[lvl]) };
  }

  // 4. Still has active normal todos
  if (activeTodos.length > 0) {
    const sample = truncate(activeTodos[0].title);
    const pool: Record<PetRoastLevel, string[]> = {
      polite: [
        `Masih ada ${activeTodos.length} tugas aktif. Yuk selesaikan "${sample}" satu per satu!`,
        `Fokus pelan-pelan ya, ${activeTodos.length} tugas lagi menuju tuntas hari ini.`,
      ],
      chill: [
        `Sisa ${activeTodos.length} tugas lagi nih, salah satunya "${sample}". Gas dikit lagi kelar!`,
        `Jangan cuma dipandangin dong daftar To-Do-nya, "${sample}" siap dicentang tuh.`,
      ],
      savage: [
        `Tugas "${sample}" udah nunggu dari tadi, bukan buat dijadiin pajangan wallpaper ya!`,
        `Masih ada ${activeTodos.length} tugas nongkrong di To-Do. Yuk kurangin bengong, banyakin centang!`,
      ],
      orator: [
        `HEYY!! "${sample}" masih nongkrong di daftar To-Do! Janji kerja jangan cuma jadi wacana dong!!`,
        `Masih ada ${activeTodos.length} program kerja belum terealisasi! Rakyat desktop menuntut aksi nyata, bukan rapat terus!`,
        `SAYA PANTAU TERUS!! "${sample}" kapan mau dicentang? Jangan sampai turun ke jalan nih saya!`,
      ],
    };
    return { mood: activeTodos.length >= 4 ? 'judging' : 'idle', message: pick(pool[lvl]) };
  }

  // 5. All Todos Done!
  const charBonus =
    ctx.character === 'capybara'
      ? 'Kerjaan beres semua. Saatnya santai kayak Capybara pakai jeruk di kepala 🍊'
      : 'Semua tugas beres! Saatnya ngopi dulu dan jangan lupa peregangan.';

  const pool: Record<PetRoastLevel, string[]> = {
    polite: [
      charBonus,
      `Keren! Semua daftar To-Do sudah tuntas. Pertahankan ritme kerjanya ya!`,
    ],
    chill: [
      charBonus,
      `To-Do bersih kinclong! Hebat juga ternyata Bos aku hari ini.`,
    ],
    savage: [
      `Lho, tumben semua tugas beres? Beneran kelar atau belum ditambahin aja nih? 👀`,
      `To-Do kosong nih! Kalau emang udah kelar semua, salut sih — gas ngopi dulu!`,
    ],
    orator: [
      `RAPAT PARIPURNA SELESAI!! Semua agenda tuntas 100%, saatnya masa reses sambil ngopi! ☕`,
      `HIDUP PEKERJA!! Target hari ini tercapai tanpa drama! Layak dapat tunjangan kopi susu!`,
      `Lho, To-Do kosong bersih?! Luar biasa, ini baru kinerja nyata bukan pencitraan semata!`,
    ],
  };
  return { mood: 'chill', message: pick(pool[lvl]) };
}

export function getCelebrationComment(roastLevel: PetRoastLevel, remainingCount: number): PetReaction {
  if (remainingCount === 0) {
    const pool: Record<PetRoastLevel, string[]> = {
      polite: ['Hore! Semua tugas selesai hari ini. Kerja bagus!'],
      chill: ['BOOM! Semua tugas beres! Produktif maksimal hari ini!'],
      savage: ['Wah, akhirnya kelar semua juga! Kirain bakal jadi warisan anak cucu. Mantap!'],
      orator: [
        'KETOK PALU!! SAH!! Semua agenda kerja hari ini resmi tuntas 100%!!',
        'MERDEKA!! Semua tugas berhasil dituntaskan demi kemakmuran bersama!',
      ],
    };
    return { mood: 'happy', message: pick(pool[roastLevel]) };
  }

  const pool: Record<PetRoastLevel, string[]> = {
    polite: [`Mantap! 1 tugas selesai, tinggal ${remainingCount} lagi.`],
    chill: [`Nah gitu dong! 1 kelar, sisa ${remainingCount} tugas lagi. Gas terus!`],
    savage: [`Akhirnya ada yang dicentang juga! Lanjut ${remainingCount} sisanya, jangan kendor!`],
    orator: [
      `SAH!! Satu program kerja terealisasi! Sisa ${remainingCount} agenda lagi, lanjutkan perjuangan!!`,
      `HIDUP PEKERJA!! 1 tugas beres, tinggal ${remainingCount} lagi sebelum jam pulang!`,
    ],
  };
  return { mood: 'happy', message: pick(pool[roastLevel]) };
}

export function getEvidenceUploadedComment(roastLevel: PetRoastLevel): PetReaction {
  const pool: Record<PetRoastLevel, string[]> = {
    polite: ['Bukti dukung tersimpan rapi! Laporan akhir bulan pasti mulus.'],
    chill: ['Sip, bukti dukung aman terkendali! Nanti ekspor Excel tinggal klik.'],
    savage: ['Nah gitu dong ada buktinya, biar nggak dikira ngarang pas laporan kinerja!'],
    orator: [
      'BUKTI OTENTIK AMAN!! Dijamin lolos audit WTP (Wajar Tanpa Pengecualian)!!',
      'Transparan dan akuntabel! Bukti dukung sudah masuk berkas negara!',
    ],
  };
  return { mood: 'happy', message: pick(pool[roastLevel]) };
}

export function getPettedComment(character: PetCharacterId, roastLevel: PetRoastLevel): PetReaction {
  const sound =
    character === 'capybara'
      ? 'Hmm~ santai banget dielus 🍊'
      : character === 'orange-cat'
        ? 'Meoww! Jangan cuma ngelus aku, kerjaan juga dielus dong!'
        : 'Purrr~ nyaman banget~';

  if (roastLevel === 'orator') {
    const pool = [
      'Eits, jangan coba-coba menyuap saya dengan elusan! Kerja tetap saya pantau!!',
      'Walaupun dielus, saya tetap independen dan tidak bisa dibungkam!!',
      'Oke elusannya diterima sebagai bentuk diplomasi, tapi habis ini lanjut kerja ya!',
    ];
    return { mood: 'petted', message: pick(pool) };
  }

  if (roastLevel === 'savage') {
    const pool = [
      sound,
      'Dielus terus nih, lagi menghindari kerjaan ya? 😼',
      'Boleh ngelus, tapi habis ini minimal centang 1 To-Do ya!',
    ];
    return { mood: 'petted', message: pick(pool) };
  }
  return { mood: 'petted', message: sound };
}

export function getDraggedComment(roastLevel: PetRoastLevel): PetReaction {
  const pool: Record<PetRoastLevel, string[]> = {
    polite: [
      'Eh eh, mau dipindah ke mana nih? Pelan-pelan ya!',
      'Wuuush~ terbang! Taruh di tempat yang nyaman ya!',
    ],
    chill: [
      'WOY PELAN-PELAN!! Pusing nih digeret-geret!',
      'Ehhh jangan digantung dong, taruh yang bener!',
      'Tolong rakyat kecil diculik di desktop!!',
    ],
    savage: [
      'WOY!! LEPASIN!! Ini penganiayaan anabul desktop!!',
      'HEH!! Jangan main seret seenaknya dong, saya bukan file sampah!',
      'TOLONG!! Saya dibungkam dan dipindahkan paksa!!',
    ],
    orator: [
      'TOLONG!! RAKYAT KECIL DIANIAYA!!',
      'SAYA AKAN LAWAN!! LEPASIN SAYA SEKARANG!!',
      'WOY!! INI PEMBUNGKAMAN!! HAK ASASI ANABUL DILANGGAR!!',
      'TURUNKAN SAYA!! INI PENGUSIRAN PAKSA TANPA SURAT TUGAS!!',
      'TOLONG AKU DIBUNGKAM PENGUASA DESKTOP!!',
    ],
  };
  return { mood: 'dragged', message: pick(pool[roastLevel]) };
}

export function getDroppedComment(roastLevel: PetRoastLevel): PetReaction {
  const pool: Record<PetRoastLevel, string[]> = {
    polite: ['Posisi baru terasa nyaman, terima kasih!'],
    chill: ['Fiuuh, akhirnya mendarat dengan selamat!'],
    savage: ['Kasaran banget sih naruhnya, untung aku sabar!'],
    orator: [
      'Hmph! Awas ya, tindakan represif ini sudah masuk berita acara!!',
      'Saya catat ya kelakuan Anda! Tapi oke lah, posisinya lumayan strategis.',
      'Rakyat kecil akhirnya dibebaskan! Saya tetap akan mengawasi kinerja Anda!!',
    ],
  };
  return { mood: 'judging', message: pick(pool[roastLevel]) };
}
