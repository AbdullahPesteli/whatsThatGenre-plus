/**
 * Dış istek kapısı — görev şartı 10: dış API'lere saniyede ≤1 istek, 429'da geri çekil.
 *
 * Her istek `qa/dna-282/istekler/<kaynak>.jsonl` dosyasına tek satır olarak yazılır
 * (yöntem, url, durum, ms, boyut, hata). Rapor «gerçek istek log'u» derken bu dosyaları
 * gösterir; log yoksa o satır UNMEASURED demektir.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const KOK = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const ISTEK_DIZIN = path.join(KOK, "istekler");
fs.mkdirSync(ISTEK_DIZIN, { recursive: true });

const UA = "wtg-dna-research/1.0 ( kanban AR-GE, salt-okur )";
const ARALIK_MS = 1100;

let sonIstek = 0;
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Tek istek. 429/5xx'te artan beklemeyle en çok 4 deneme; hata fırlatırsa çağıran
 * yakalar ve o satırı UNMEASURED diye işaretler.
 */
export async function at(kaynak, url, secenek = {}) {
  const { method = "GET", headers = {}, body, timeout = 25000, deneme = 4 } = secenek;
  let sonHata;
  for (let i = 0; i < deneme; i++) {
    const gecen = Date.now() - sonIstek;
    if (gecen < ARALIK_MS) await bekle(ARALIK_MS - gecen);
    sonIstek = Date.now();
    const t0 = Date.now();
    let res;
    try {
      res = await fetch(url, {
        method,
        headers: { "User-Agent": UA, Accept: "application/json", ...headers },
        body,
        signal: AbortSignal.timeout(timeout),
      });
    } catch (error) {
      const ms = Date.now() - t0;
      yaz(kaynak, { url, yontem: method, durum: 0, ms, boyut: 0, hata: String(error?.message ?? error) });
      sonHata = error;
      await bekle(1500 * (i + 1));
      continue;
    }
    const metin = await res.text().catch(() => "");
    const ms = Date.now() - t0;
    yaz(kaynak, {
      url,
      yontem: method,
      durum: res.status,
      ms,
      boyut: metin.length,
      hata: res.ok ? undefined : metin.slice(0, 180),
    });
    if (res.status === 429 || res.status >= 500) {
      // MusicBrainz 503 = hız sınırı; 1 sn'lik taban aralık tek başına yetmiyor.
      await bekle(3000 * (i + 1));
      sonHata = new Error(`HTTP ${res.status}`);
      continue;
    }
    return { durum: res.status, metin, tamam: res.ok };
  }
  throw sonHata ?? new Error(`istek basarisiz: ${url}`);
}

function yaz(kaynak, satir) {
  fs.appendFileSync(path.join(ISTEK_DIZIN, `${kaynak}.jsonl`), `${JSON.stringify(satir)}\n`);
}

export async function json(kaynak, url, secenek) {
  const r = await at(kaynak, url, secenek);
  let veri = null;
  try {
    veri = JSON.parse(r.metin);
  } catch {
    veri = null;
  }
  return { ...r, veri };
}

/** Basit kalıcı önbellek: her kaynak yanıtını adıyla saklar, tekrar koşuda istek atmaz. */
export class Onbellek {
  constructor(dosya = path.join(KOK, "onbellek.json")) {
    this.dosya = dosya;
    this.harita = {};
    if (fs.existsSync(dosya)) {
      try {
        this.harita = JSON.parse(fs.readFileSync(dosya, "utf8"));
      } catch {
        this.harita = {};
      }
    }
  }
  al(anahtar) {
    return Object.prototype.hasOwnProperty.call(this.harita, anahtar) ? this.harita[anahtar] : undefined;
  }
  koy(anahtar, deger) {
    this.harita[anahtar] = deger;
    fs.writeFileSync(this.dosya, JSON.stringify(this.harita));
    return deger;
  }
}

export const yazJson = (ad, veri) => {
  const dosya = path.join(KOK, ad);
  fs.writeFileSync(dosya, `${JSON.stringify(veri, null, 1)}\n`);
  return dosya;
};
