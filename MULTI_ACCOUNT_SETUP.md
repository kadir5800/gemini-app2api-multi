# Çoklu Hesaplı & Doğrudan Studio Antigravity Eklentisi — Kurulum Rehberi

Bu çatal (fork), `gemini-app2api` içindeki `extensions/antigravity` ve `extensions/mcp` eklentisini **harici bir gateway sunucusu olmadan** şu iki özellik ile genişletir:

1. **Çoklu Google Hesap Havuzu (`extensions/mcp/account-pool.js`):**
   - `~/.gemini-app2api-mcp/accounts.json` (`0600`) dosyasında birden fazla Google OAuth hesabı tutar.
   - **Otomatik (`auto`) mod:** Kalan kotaya ve sağlık durumuna göre hesap seçer; `429` / kota / yetki hatasında sıradaki sağlıklı hesaba otomatik geçiş yapar.
   - **Manuel (`manual`) mod:** Sabit seçili hesabı kullanır.
   - Eski tek hesaplı `auth.json` varsa bozmadan otomatik havuza dahil eder.
2. **Aracı Model Gerektirmeyen Doğrudan Studio (`extensions/mcp/studio-panel.js`):**
   - Antigravity **Gemini App** panelindeki **Sohbet / Studio** sekmesi üzerinden aracı model harcamadan doğrudan:
     - Çok turlu sohbet (model + düşünme seviyesi + sistem talimatı + görsel/PDF eki)
     - Google Arama (kaynak listesi ile)
     - Nano Banana görsel üretme / düzenleme
     - Lyria 3.5 müzik üretme (MP3 / MP4 + kapak görseli)
     - Veo video / GIF üretme (16:9 / 9:16 + referans görsel)

## Gereksinimler

- **Node.js `>= 22`**
- **Antigravity App / IDE / `agy` CLI**
- Bir veya daha fazla uygun Google Gemini hesabı

## Başka Bir Bilgisayarda Hızlı Kurulum

```sh
git clone <BU-REPO-URL>
cd gemini-app2api
```

### Windows (PowerShell)

```powershell
# Eklentiyi kurar, bu bilgisayarın yerel yolunu mcp_config.json içine otomatik yazar
.\install-antigravity.ps1

# İsteğe bağlı: agy.exe klasörünü de kullanıcı PATH'ine ekler
.\install-antigravity.ps1 -AddAgyToPath
```

### macOS / Linux

```sh
chmod +x install-antigravity.sh
./install-antigravity.sh
```

### Evrensel (Tüm İşletim Sistemleri)

```sh
node install-antigravity.mjs
```

> Kurulum öncesi ne yapılacağını görmek için `--dry-run` (PowerShell'de `-DryRun`) kullanabilirsiniz.

## Hesap Ekleme ve Kullanım

### Antigravity Panelinden (Önerilen)

1. Antigravity'yi yenileyin veya yeni bir sohbet açın.
2. **Gemini App** panelini açın.
3. **Hesaplar** sekmesinden **+ Hesap Ekle** butonuna basarak birden fazla Google hesabı bağlayın (farklı tarayıcı profili için **Linki Kopyala** seçeneğini kullanabilirsiniz).
4. **Sohbet / Studio** sekmesinden aracı model kullanmadan doğrudan sohbet/arama/medya üretimi yapın.

### Terminalden (CLI)

```sh
node extensions/mcp/cli.js accounts add
node extensions/mcp/cli.js accounts list
node extensions/mcp/cli.js accounts mode auto     # veya: manual
node extensions/mcp/cli.js accounts select <id>
node extensions/mcp/cli.js accounts remove <id>
```

## Not

- Kurulum scripti **bu repo içindeki** `extensions/antigravity/mcp_config.json` dosyasını değiştirmez; makineye özel mutlak yolu yalnızca kurulu kopyaya (`~/.gemini/config/plugins/agy-gemini-app/mcp_config.json`) yazar.
- Testleri çalıştırmak için:

```sh
node --test test/mcp-multi-account-studio.test.mjs
```
