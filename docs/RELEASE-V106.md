# V106 — Test ve işletim notları

## Özellikler
Hikâye modunda belediye günü başına üç sipariş, 45 saniyelik teslimat aralığı, yeni belediye günleri arasında 60 saniyelik bekleme. Önceki gerçek zamanlı inşaat ve üretim süreleri korunur. Harita düğmeleri, maliyetleri ve mevcut iş durumunu yeniden kontrol eder. Pazar stokundan bulut şehrine tek yönlü malzeme gönderilebilir; yerel kayıtlar online stok, kredi, haftalık sıralama veya rank kazanamaz. Müttefik yardımı, alıcının açık işlemiyle ve kayıt sürümü kontrolüyle uygulanır.

## Testler
`npm test` motor ve mock güvenlik senaryolarını çalıştırır. Mock testleri gerçek PostgreSQL işlem izolasyonunun kanıtı değildir; ayrı veri tabanında iki sentetik profil ile eşzamanlı transfer, tekrar deneme, engellenmiş arkadaş ve kayıt sürümü çakışması test edilmelidir.

## V104 kapasite testi (henüz çalıştırılmadı)
Ayrı, yerel PostgreSQL ve sunucu; yalnızca sentetik profiller. 100 farklı test profil tokenini ortam değişkeni `LOAD_TEST_TOKENS` (JSON dizisi) olarak ver. `LOAD_TEST_ISOLATED=1 LOAD_TEST_URL=http://127.0.0.1:3000 node scripts/isolated-load.mjs` çalıştır. Bu araç config ve bulut okuma yükünü ölçer, gerçek turnuva ve yazma trafiği için ayrı entegrasyon testi gerekir. Canlı siteye yöneltme. Tokenleri ve ölçüm ham verilerini repoya yükleme.

## V105 yedekleme (henüz etkinleştirilmedi)
Veri tabanı yöneticisi, özel ve kalıcı yedek hedefi ile age alıcısını yapılandırdıktan sonra `bash scripts/backup-postgres.sh` komutunu günlük bir zamanlayıcıda çalıştırabilir. Ortam değişkenleri gizli tutulmalı. Yedek dosyası şifrelenir, repoya veya herkese açık CI artifactlerine konmamalı. Kurulumdan önce izinler ve saklama süresi belirlenmeli; ayrı, boş yerel `ulukent_restore_*` veritabanında `RESTORE_TEST_CONFIRM=ISOLATED bash scripts/restore-test.sh` ile geri yükleme denemesi yapılmalı. Sonrasında tablo/satır sayıları, referanslar ve uygulama davranışı kontrol edilmeli. Bu dosyalar etkin otomatik yedekleme veya doğrulanmış kurtarma garantisi değildir.

## TÜBİTAK
Ön/son test soruları, puanlama ve araştırma-v40 protokolü değiştirilmedi. Yeni kalite CSV'si ilk uygun profil oturumlarını kullanır, beşten az katılımcılı grupları gizler, eksik ve geçersiz verileri ayırır. Ham saha verileri, onamlar ve gerçek Ulukent coğrafi verileri bağımsız doğrulanmalıdır; istatistiksel anlamlılık veya nedensel çıkarım yapılmaz.
