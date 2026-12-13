<div align="center">

# 🎲 101 Okey Pro

**Three.js ile 3 boyutlu geleneksel Türk kahvehane masasında gerçek zamanlı 101 Okey (Yüzbir) deneyimi**

[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-0.187-000000?style=flat-square&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-4.8-010101?style=flat-square&logo=socketdotio&logoColor=white)](https://socket.io/)

</div>

---

## ✨ Öne Çıkan Özellikler

### 🪑 3 Boyutlu Geleneksel Kahvehane Masası (Three.js)
- **Zengin Prosedürel Materyaller:** Maun çerçeveli yeşil çuha masa, pirinç detaylar, kahvehane ince belli çay bardağı ve gerçekçi fildişi dokulu okey taşları.
- **30 Yuvalı 3B Ahşap Istaka:** Üst ve alt rafa sahip oyulmuş tek parça ahşap ıstaka, yeşil çuha zemin şeritleri ve eğimli taş yerleşimi.
- **Masaya Sabitlenmiş 3B Aksiyon Konsolu:** Istakanın hemen önünde oyuncuya dönük **Seri Diz**, **Çift Diz**, **Seri Aç**, **Çift Aç**, **Otomatik İşle**, **Geri Al** butonları ve canlı **Per Toplamı** göstergesi.
- **Gerçek Sayılı 5'li Merkez Desteler:** Ortadaki ahşap tablada gösterge taşıyla birlikte kalan gerçek taş sayısını yansıtan, kenar çizgilerinden tek tek sayılabilen 5'li desteler ve aktif desteyi takip eden parlama halkası.
- **Ayrıştırılmış Masa Bölgeleri:** Sol yarıda **PERLER**, sağ yarıda **ÇİFTLER** için ayrı yerleştirme şeritleri; dört köşede ıstaka gölgesinin dışında konumlandırılmış ıskarta tabakları.
- **Akıcı Taş Fiziği ve Animasyonlar:** Desteden çekilen, yerden alınan, perlerin üzerine işlenen veya ıskartaya atılan taşlar için yumuşak uçuş animasyonları.

### 🧠 Tam 101 Okey Motoru & Yapay Zekâ
- **Standart (101+) ve Katlamalı Modlar:**
  - En az **101 puanlık** seri/grup açma veya en az **5 çift** açma.
  - Katlamalı modda bir önceki açılan elin skorunu aşma kuralı.
  - Yere açılmış perlere ve çiftlere taş işleme, **Otomatik İşle** ile uygun taşları tek tıkla yerleştirme ve yerdeki **Okey** taşını kendi taşınızla takas etme.
  - Aynı tur içindeki açılışları **Geri Al** ile iptal etme ve yerden alınan taşı kullanmadan geri bırakma koruması.
  - **Elden Bitme**, **Okey Atarak Bitme**, **Çift Açma** ve **İşlek Taş Atma** ceza/çarpan kuralları.
- **Akıllı AI Rakipler:** Per ve çift dizen, puan eşiğine göre el açan, masadaki perlere taş işleyen ve taş atma stratejisi kuran 3 yapay zekâ botu.

### 🌐 Tek Oyunculu ve Çok Oyunculu Destek
- **Çevrimdışı Hızlı Oyun:** Tek tıkla Standart veya Katlamalı masa kurarak 3 bota karşı anında oynayın.
- **Çok Oyunculu Odalar (Socket.IO):** Oda kodu oluşturup arkadaşlarınızı davet edin; eksik koltuklar otomatik olarak botlarla doldurulur.
- **Ses Efektleri & İstatistikler:** Web Audio tabanlı taş dizme/atma/dağıtma sesleri ve tarayıcıda saklanan kazanma oranı & en iyi skor istatistikleri.

---

## 🎮 3B Masa ve Kamera Kontrolleri

| Eylem | Kontrol |
| :--- | :--- |
| **Taş Seçme** | Taşa **Sol Tık** |
| **Taş Sürükleme / Yer Değiştirme** | Taşı **Sol Tık + Sürükle** ile ıstakadaki 30 yuva arasında taşıma |
| **Taş İşleme / Okey Takası** | Taşı sürükleyip masadaki **3B per veya çiftin üzerine** bırakma |
| **Taş Atma (Iskarta)** | Sağdaki ıskarta tabağına sürükleme, taşa **Çift Tık** veya sağ panelden **Seçili Taşı At** |
| **Desteden / Yerden Çekme** | Merkezdeki 5'li destelere veya sol köşedeki atılan taşa tıklama |
| **Kamera Döndürme** | **Sağ Tık + Sürükle** |
| **Masa Kaydırma (Pan)** | **Orta Tık (Tekerlek) + Sürükle** |
| **Yakınlaştırma (Zoom)** | **Fare Tekerleği** |
| **Sağ Kontrol Panelini Gizle/Göster** | **`H`** tuşu |

> **Kamera Açıları:** Sağ paneldeki **Oyuncu Açısı**, **Yakın Istaka**, **Kuşbakışı** ve **Kahvehane** ön ayarlarıyla tek tıkla en rahat görüş açısına geçebilirsiniz.

---

## 🚀 Kurulum ve Çalıştırma

### Gereksinimler
- **Node.js** `v18+` (önerilen `v20+`)
- **npm**

### Yerel Geliştirme

```bash
# 1. Bağımlılıkları yükleyin
npm install

# 2. Geliştirme sunucusunu başlatın (Express + Socket.IO + Vite)
npm run dev
```

Uygulama varsayılan olarak `http://localhost:3000` adresinde çalışır.

### Derleme ve Doğrulama

```bash
# TypeScript tip kontrolü
npm run lint

# Üretim derlemesi (Client -> dist/, Server -> dist/server.cjs)
npm run build

# Üretim sunucusunu başlatma
npm start
```

---

## 🛠️ Teknoloji Yığını

| Katman | Teknoloji |
| :--- | :--- |
| **Arayüz** | React 19, TypeScript, Tailwind CSS 4, Lucide Icons, Motion |
| **3B Grafik Motoru** | Three.js (`OrbitControls`, `RoomEnvironment`, prosedürel Canvas dokular) |
| **Sunucu & Çok Oyunculu** | Node.js, Express, Socket.IO |
| **Derleme** | Vite 6, esbuild, tsx |

---

## 📁 Proje Yapısı

```text
├── server.ts                    # Express + Socket.IO oda ve oyun sunucusu
├── src/
│   ├── App.tsx                  # Ana oyun akışı, lobi, sağ kontrol paneli, kurallar ve istatistikler
│   ├── types.ts                 # Oyun, taş, oyuncu ve durum tipleri
│   ├── logic/
│   │   └── okeyEngine.ts        # 101 Okey kuralları, per/çift doğrulama, puanlama ve bot yapay zekâsı
│   ├── three/
│   │   ├── OkeyTable3D.tsx      # Three.js sahne yönetimi, ışın yakalama, sürükle-bırak ve animasyonlar
│   │   ├── tableModels.ts       # Kahvehane masası, 3B ıstaka, sabit buton konsolu ve çay bardağı modelleri
│   │   └── proceduralTextures.ts# Maun, çuha, taş yüzü/arkası/kenarı ve buton dokuları
│   └── hooks/
│       ├── useSound.ts          # Prosedürel Web Audio oyun sesleri
│       └── useStats.ts          # Yerel maç istatistikleri yönetimi
└── package.json
```

---

## 📜 Lisans

Bu proje Apache-2.0 lisansı ile sunulmaktadır.
