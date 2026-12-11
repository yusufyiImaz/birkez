<h1 align="center">birkez</h1>

<p align="center">
  <b>Bir kez okununca kendini imha eden gizli notlar.</b><br>
  Uçtan uca şifreli; tarayıcıdan ya da terminalden. Sunucu ne yazdığını hiçbir zaman göremez.
</p>

<p align="center">
  <a href="https://github.com/yusufiyilmaz/birkez/actions/workflows/tests.yml"><img src="https://github.com/yusufiyilmaz/birkez/actions/workflows/tests.yml/badge.svg" alt="tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/runtime%20deps-0-brightgreen" alt="sıfır bağımlılık">
</p>

<p align="center"><a href="README.md">English</a> | <b>Türkçe</b></p>

<p align="center">
  <img src="docs/demo-web.gif" width="640" alt="Not yazılıyor, link alınıyor, link bir kez açılıyor, ikinci açılışta not yok">
</p>

Şifre, IBAN, API anahtarı ya da Wi-Fi şifresini WhatsApp, Slack veya e-postaya yapıştırma; orada sonsuza kadar kalır. Onun yerine link gönder: link **bir kez** açılır, sonra not yok olur.

## Kullanım

### Tarayıcıdan

Notu yaz, linki al, gönder. Alıcı "Notu göster"e basınca not açılır ve sunucudan silinir.

### Terminalden

<p align="center">
  <img src="docs/demo-cli.gif" width="820" alt="cat .env | birkez bir kerelik link üretiyor; ikinci okuma başarısız">
</p>

```bash
export BIRKEZ_SERVER=https://senin-birkez.example     # kendi sunucun (aşağıda: Yayınlama)

npx github:yusufyiImaz/birkez "wifi şifresi: kedi123"       # not argüman olarak
cat .env | npx github:yusufyiImaz/birkez --ttl 1h           # ya da stdin ile, 1 saatte silinir
npx github:yusufyiImaz/birkez -p "kasa kodu"                # ek parola sor
npx github:yusufyiImaz/birkez read https://senin-birkez.example/n/…#…    # notu terminalde aç
```

> **birkez henüz npm'de değil.** Düz `npx birkez` komutunu kullanma: bu ad npm'de boşta olduğu için başkasının kodunu çalıştırabilir.

Link stdout'a, diğer her şey stderr'e yazılır; çıktıyı `pbcopy` komutuna verirsen sadece link kopyalanır. Terminalde oluşturulan link tarayıcıda, tarayıcıda oluşturulan link terminalde açılır. Betiklerde parola sorusu yerine `BIRKEZ_PASSWORD` kullanılabilir.

## Kendi sunucunda yayınla

### Cloudflare (ücretsiz, tek tık)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/yusufiyilmaz/birkez)

Ya da klonladıktan sonra:

```bash
npm install
npx wrangler login
npm run deploy        # ilk seferde D1 veritabanını oluşturur, sonra tabloları kurar
```

### Docker

```bash
docker build -t birkez .
docker run -d -p 8787:8787 -v birkez-data:/data birkez     # http://localhost:8787
```

Gerçek bir sunucuda [`docker-compose.yml`](docker-compose.yml) kullan: önüne otomatik HTTPS veren [Caddy](https://caddyserver.com) koyar. Dosyaya alan adını yaz, `docker compose up -d` çalıştır. **HTTPS şart**: tarayıcılar Web Crypto API'yi sadece güvenli adreslerde (ve `localhost`'ta) açar.

İmaj, aynı Worker kodunu Cloudflare'in açık kaynak çalışma ortamı [workerd](https://github.com/cloudflare/workerd) ile çalıştırır; veritabanı `/data` içindeki yerel bir SQLite dosyasıdır. Kişisel ve ekip kullanımı için uygundur. Ters vekil arkasında tüm istekler vekilden geliyormuş gibi görünebilir; bu durumda IP başına hız sınırları ortak sınıra dönüşür.

## Nasıl çalışır

```mermaid
sequenceDiagram
    participant S as Gönderen (tarayıcı ya da CLI)
    participant W as Sunucu (Cloudflare Worker + D1)
    participant R as Alıcı (tarayıcı ya da CLI)
    S->>S: rastgele 256 bit anahtar, AES-256-GCM ile şifrele
    S->>W: şifreli not + iv + okuma fişinin özeti (anahtar asla)
    W-->>S: not numarası
    Note over S: link = /n/{numara}#{anahtar}<br/># sonrası cihazdan hiç çıkmaz
    S-->>R: link WhatsApp, e-posta... ile gönderilir
    R->>W: GET /api/notes/{numara} (var mı? parolalı mı?)
    R->>W: "Notu göster"den sonra okuma fişiyle POST /read
    W->>W: DELETE ... RETURNING (tek sorguda oku ve sil)
    W-->>R: şifreli not
    R->>R: linkteki anahtarla çöz
```

1. Notu yazarsın. Tarayıcın (ya da CLI) rastgele bir anahtar üretir ve notu **senin cihazında** şifreler (AES-256-GCM).
2. Sunucuya sadece şifreli hali gider. Sana `https://birkez.example.workers.dev/n/Xk3p9Qa2…#anahtar` gibi bir link verilir.
3. Linki açan kişi "Notu göster"e basınca şifreli not sunucudan alınır ve **aynı anda silinir**. Tarayıcı, linkteki anahtarla notu çözer.

## Güvenlik modeli

- **Sunucu notu okuyamaz.** Anahtar linkin `#` işaretinden sonraki kısmındadır; tarayıcılar bu kısmı sunucuya hiç göndermez. Veritabanı çalınsa bile elde edilen sadece anlamsız şifreli veridir.
- **Tek okuma garantisi.** Not, okunduğu sorguda silinir (`DELETE ... RETURNING`); birkaç kişi aynı anda açmaya çalışsa bile sadece biri görür.
- **Link önizleme botlarına karşı korumalı.** WhatsApp ya da Telegram linki önizlemek için açtığında not yanmaz; not ancak "Notu göster" butonuna basılınca `POST` isteğiyle alınır.
- **İsteğe bağlı ek parola.** Asıl anahtar, link anahtarı ile parolanın PBKDF2-SHA256 (600.000 tur) özetinin XOR'udur; link tek başına başkasının eline geçse bile notu açamaz. Parola tarayıcıdan hiç çıkmaz.
- **Yanlış parola notu yakmaz.** Tarayıcı, doğru anahtara sahip olduğunu anahtardan türetilen bir okuma fişiyle kanıtlar; sunucu fişin sadece SHA-256 özetini saklar ve notu yalnızca tutan fişe verir. 5 yanlış denemeden sonra not silinir. Linkin sadece numarasını bilen biri (`#` anahtarı olmadan) da notu yakamaz.
- **Not uzunluğu gizlenir.** Notlar şifrelenmeden önce sabit boylara (256 B, 1 KB, 4 KB, 16 KB, 40 KB) doldurulur; "evet" ile uzun bir IBAN sunucuya aynı boyda görünür.
- **Hız sınırı.** Her IP dakikada en fazla 10 not oluşturabilir ve 30 okuma denemesi yapabilir; script ile spam ve fiş tahmini engellenir.
- **Süre sınırı.** Okunmayan notlar seçilen süre (1 saat / 1 gün / 7 gün) dolunca silinir; saatlik bir görev temizlik yapar.
- **Sıkılaştırılmış sayfalar.** Sıkı Content Security Policy (sadece sitenin kendi scriptleri, satır içi kod yok), `Referrer-Policy: no-referrer`, üçüncü taraf script ya da yazı tipi yok. Okuma sayfası açılır açılmaz anahtar adres çubuğundan ve tarayıcı geçmişinden silinir.

## Bilinen sınırlar

Bu tasarımın neye karşı koruyamadığını dürüstçe yazmak gerekirse:

- **Sunucunun gönderdiği koda güvenmek zorundasın.** Tarayıcıda şifreleme yapan her araçta olduğu gibi, sunucunun kendisi ele geçirilirse saldırgan anahtarları sızdıran değiştirilmiş bir JavaScript sunabilir. Kod açık kaynak olduğu için incelenebilir ama tarayıcı bunu kendi başına doğrulayamaz. (CLI'da bu sorun yok: kodu senin bilgisayarında.)
- **Linkin tamamına sahip olan notu okuyabilir.** Link (ve varsa parola) alıcı açmadan önce sızarsa başkası önce okuyabilir. Bu durumda alıcı "Bu not artık yok" görür; en azından notun okunduğu ortaya çıkar.
- **Üst veri sunucuya görünür:** IP adresleri, zamanlar ve notun boy kovası.
- **Alıcı notu yine de kopyalayabilir.** Tek okuma, notun sunucudan silinmesi demektir; alıcının ekran görüntüsü almasını engellemez.

## Kullanılan teknolojiler

- **Tarayıcı:** Sade HTML/CSS/JS, Web Crypto API (AES-256-GCM, PBKDF2, SHA-256); derleme adımı ve üçüncü taraf kod yok
- **CLI:** Node.js 22+, bağımlılık yok; tarayıcının `crypto.js` dosyasını kullanır
- **Sunucu:** Cloudflare Workers + D1 (SQLite), Workers Rate Limiting, süresi dolan notlar için saatlik zamanlanmış görev
- **Kendi sunucunda:** aynı Worker'ı workerd ile çalıştıran Docker imajı
- **Testler:** Node'un yerleşik test aracı. Birim, sunucu ve CLI testleri gerçek bir yerel D1 veritabanında çalışır; tarayıcı testleri başsız Chrome/Edge'i DevTools Protocol ile, ek paket olmadan yönetir; Docker imajı derlenip CLI ile denenir. Hepsi her push'ta GitHub Actions'ta çalışır.

## Proje yapısı

```
public/            tarayıcıya giden sayfalar
  crypto.js        şifreleme, doldurma, parola ve okuma fişi (CLI ve testlerle ortak)
  app.js           not yazma sayfası
  read.js          okuma sayfası
  _headers         güvenlik başlıkları (CSP vb.)
src/
  worker.js        API: oluştur, kontrol et, oku ve sil; hız sınırı; temizlik görevi
  limits.js        sabitler
cli/               komut satırı aracı
migrations/        D1 veritabanı şeması
docker/            konteyner başlangıç betiği (Dockerfile ve docker-compose.yml kök klasörde)
test/              birim + sunucu + CLI testleri    (npm test)
e2e/               tarayıcı testleri, ekran görüntüleri (npm run test:e2e, npm run screenshots)
```

## Kendi bilgisayarında çalıştırma

Node.js 22 veya üstü gerekir.

```bash
npm install
npm run db:local     # yerel veritabanı tablolarını oluştur (bir kez)
npm run dev          # http://localhost:8791
npm test             # birim + sunucu + CLI testleri
npm run test:e2e     # tarayıcı testleri (Chrome ya da Edge gerekir)
```

## Yol haritası

- [x] Tarayıcıda şifreleme / çözme
- [x] Sunucu (Cloudflare Workers + D1 veritabanı)
- [x] Okuma sayfası ve "Notu göster" adımı
- [x] Süre sınırı ve isteğe bağlı ek parola
- [x] Uzunluk gizleme ve hız sınırı
- [x] CI'da birim, sunucu ve tarayıcı testleri
- [x] CLI
- [x] Docker imajı ve tek tıkla Cloudflare yayını
- [ ] Herkese açık sunucu
- [ ] İngilizce arayüz
- [ ] Gönderen için okundu bilgisi ve iptal linki

## Güvenlik

Bir güvenlik açığı mı buldun? [SECURITY.md](SECURITY.md) dosyasına bak.

## Lisans

[MIT](LICENSE)
