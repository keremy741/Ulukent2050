# Sürdürülebilir Şehirler/Ulukent — 10 turluk kontrollü deney

25 Aralık 2026 tarihli raporun Tablo 5–7 ve Şekil 2–4 verileri. [Ana oyun](https://github.com/keremy741/Ulukent2050/blob/7f780d463c75e28707aaa761c2d78d9b1bc4f545/public/index.html) gibi her deneme 10 tur sürer. [V106](https://github.com/keremy741/Ulukent2050/blob/ba2b1b5de45c75ee3b2d304e210564fbab13c6a9/public/index.html) karar modelinin sadeleştirilmiş uygulamasıdır. Bütçe rezervi kalan tur sayısına göre hesaplanır. Ek ekonomi, karakter ve çevrim içi özellikler kapsam dışındadır. Oyuncu kaydı kullanılmaz.

Python 3.12.16 ile bu klasörde `python deney.py tekrar` komutunu çalıştırın. Ek paket gerekmez. Üretilen iki CSV dosyası bu klasördeki dosyalarla karşılaştırılabilir.

- 202601–202630 arasındaki 30 tohum, engel türü ve zamanına göre 25 benzersiz dizi üretir. Her koşulda aynı 30 tohum dört stratejiye uygulanır. Tekrarlanan diziler korunur.
- A tarım, B su ve elektrik, C rastgele, D denge stratejisidir. C için kart seçimi tohumuna 100000 eklenir.
- sonuclar.csv dosyası 5 koşul × 30 tohum × 4 strateji için 600 bitiş kaydı içerir. Engel sayısı, bütçe, su, elektrik, tarım, çevre, ulaşım, konut, en düşük endeks, en yüksek ve en düşük endeks farkı ile dört puan kaydedilir. Ağırlıklar deney.py içindeki WEIGHTS sırasındadır.
- turlar.csv yalnızca temel koşuldaki 120 denemenin 1.200 turunu gösterir. Engel alanı boşsa yatırım kartı seçilmiştir. Tüm koşullarda toplam 6.000 tur vardır.
- Tablolarda ortalamalar ve örneklem standart sapmaları iki basamağa yuvarlanır. Farklar yuvarlamadan önce hesaplanır. Önceki 20 turluk veriler bu hesaplara katılmamıştır.
