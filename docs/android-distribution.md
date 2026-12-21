# Distribuição Android

| Destino | Identificador | Ficheiro |
| --- | --- | --- |
| Instalação directa para teste | `com.yamilook.app.preview` | `app-debug.apk` |
| Google Play | `com.yamilook.app` | `app-release.aab` |

O APK de teste aparece como **Yamilook (Teste)**. Pode coexistir com a versão
da loja. A aplicação usa a mesma origem HTTPS da versão iOS,
`https://www.yamilook.com`. O Android suporta instalação a partir da API 24
e é compilado para a API 36.

## Compilar e distribuir

1. Em **Actions → YAMILOOK Android distribution**, executa `preview-apk` e
   descarrega o APK. Para uma compilação local, usa Node 22, JDK 21, Android SDK
   36, as variáveis públicas do projecto descritas no README e os comandos:

   ```sh
   npm ci
   npm run build
   npx --no-install cap sync android
   cd android
   ./gradlew :app:assembleDebug
   ```

2. Para a versão de loja, prepara o ambiente `android-play` no GitHub com
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` e, se aplicável,
   `VITE_SUPABASE_PROJECT_ID`. Configura os segredos
   `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_UPLOAD_STORE_PASSWORD`,
   `ANDROID_UPLOAD_KEY_ALIAS` e `ANDROID_UPLOAD_KEY_PASSWORD` com a chave de
   upload da conta da organização ou do registo Android já existente.
3. Na branch `main`, executa `signed-aab` com um código de versão superior
   ao último enviado para o Google Play. Carrega o AAB verificado na faixa de
   **Testes internos** da Google Play Console com Play App Signing.

## Verificar no teste interno

- Validar login, convites e recuperação de conta, incluindo ligações que
  chegam por SMS ou e-mail. Validar a passagem para KOSOLOLA.
- Testar chamadas de voz e vídeo entre duas contas num aparelho Android real,
  bem como a recuperação depois de negar inicialmente o acesso ao microfone
  ou à câmara. Verificar vibração, partilha de fotografias, publicação e
  localização, incluindo a opção de localização aproximada.
- Os alertas de chamada nativos em segundo plano usam APNs no iOS. Para o
  Android, a entrega ainda depende da integração Firebase Cloud Messaging,
  configuração do cliente e entrega pelo servidor. Verificar o recebimento
  com o ecrã bloqueado quando essa integração estiver activa.
- Confirmar que a versão publicada em `www.yamilook.com` aplica o bloqueio
  das promoções pagas dentro da app Android, incluindo a rota de publicidade.
  Rever os restantes fluxos de pagamento segundo o seu uso na aplicação.
- Preencher Segurança dos Dados, indicar a política de privacidade e o
  endereço web para eliminação da conta e validar as credenciais de revisão.
  Confirmar o percurso de denúncia e bloqueio de conteúdo com duas contas.
