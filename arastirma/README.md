# Sürdürülebilir Şehirler/Ulukent

## Dengeli dönüşüm deneyi · 25 Aralık 2026

Bu dizin proje raporundaki Tablo 5–7 ve Şekil 2–4 için bağımsız tekrarın kodunu ve sonuçlarını içerir. İlk deneyin özgün kayıtları kullanılmadı. Kayıtlar otomatik simülasyona aittir. Oyuncu bilgisi içermez.

[Oyunu aç](https://ulukent2050.onrender.com/) · [Deneyde esas alınan V106 kuralları](https://github.com/keremy741/Ulukent2050/blob/ba2b1b5de45c75ee3b2d304e210564fbab13c6a9/public/index.html)

## Tekrar çalıştırma

1. [deney.py](deney.py) dosyasını indirin. Python 3.12 ile çalıştırın. Ek kütüphane gerekmez.
2. Dosyanın olduğu klasörde `python deney.py tekrar` komutunu verin.
3. Oluşan klasördeki dosyaları [600 bitiş kaydı](sonuclar.csv) ve [2.400 temel tur kaydı](turlar.csv) ile karşılaştırın. CSV ayırıcı virgüldür. Her strateji ve koşulda 30 deneme vardır.

## Yöntem

Her deneme 20 turdur. Başlangıç bütçesi 100, altı gösterge 50 puandır. A tarımı, B su ve elektriği, D en düşük göstergeyi önceler. C bütçeye uygun kartlardan eşit olasılıkla seçer. Tohumlar 202601–202630 arasındadır. Kart çekilişleri için tohuma 100.000 eklenir. Engel dizisi her strateji ve koşulda aynı tohumla yeniden kurulur. Canlı oyunun dinamik olayları, kullanıcılar ve ek modlar bu modelin dışında tutulur.

Her turda varsa engel şoku uygulanır. Seçilen kartın etkileri ile baskı toplanır, her gösterge 0–100 aralığına sınırlandırılır ve bütçeden maliyet düşülüp 5 birim eklenir. Model katsayıları ve sıralama kuralları kodda açıkça verilmiştir. Python sürümü 3.12.16 ile tekrar çalıştırma kontrol edilmiştir.

## Sütunların anlamı

- water, power, farm, nature, access ve housing sırasıyla su, elektrik, tarım, çevre, ulaşım ve konut endeksleridir.
- engel sütunu tur dökümünde engelin türünü, bitiş tablosunda karşılaşılan engel sayısını verir.
- puan temel ağırlıklarla hesaplanır. agirlik2, agirlik3 ve cezasiz aynı son durumun farklı katsayılarla yeniden değerlendirilmesidir.
- Tablo 5 için temel koşulda stratejiye göre puan ortalaması ve örneklem standart sapması, farm, en_dusuk, fark ve butce ortalamaları alınır. Tablo 6 için koşul ve stratejiye göre puan ortalaması alınır. Tablo 7 yalnız temel koşulun dört puan sütununu kullanır.
- Programın ekrana yazdığı sütunlar sırasıyla koşul, strateji, puan, tarım, en düşük endeks, fark, bütçe, ikinci ve üçüncü ağırlıklar, cezasız puan, engel sayısı ve temel puanın örneklem standart sapmasıdır.
