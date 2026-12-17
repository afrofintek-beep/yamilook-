# UNITEL Money API V2 — diagnóstico do erro OAuth `401 invalid_client`

Data da auditoria: 2026-12-17. Âmbito: apenas o projecto sandbox `bloylbicrdmiuemdodpb`.
Nenhuma transacção, cobrança ou alteração em produção foi feita.

## O que foi verificado no código

| Item | Resultado |
| --- | --- |
| Fluxo | `POST` ao token URL com `grant_type=client_credentials` (corpo `application/x-www-form-urlencoded`) |
| Cabeçalho | `Authorization: Basic Base64(ConsumerKey:ConsumerSecret)`, codificado uma única vez com `btoa` |
| Mapeamento | `MASSA_UNITEL_CLIENT_ID` → Consumer Key; `MASSA_UNITEL_CLIENT_SECRET` → Consumer Secret (sem inversão) |
| Espaços, quebras de linha, não-ASCII | Rejeitados; a integração fica desactivada em vez de enviar credenciais erradas |
| Aspas, prefixo `Basic`, valor já em Base64 | **Não eram detectados** — corrigido (ver abaixo) |
| Redirects | Bloqueados (`redirect: 'error'`) |
| Host | Só subdomínios de `unitel.co.ao` presentes na allowlist |
| Erros | **Todo o erro do token era reduzido a `authentication_rejected`**, sem estado HTTP nem código OAuth — corrigido |

Conclusão: a construção do pedido OAuth está conforme a RFC 6749 e com a orientação da UNITEL.
Não foi encontrado nenhum defeito que, sozinho, explique um `invalid_client` com credenciais correctas.

## Diferença entre o repositório e o que está publicado

A versão 10 da função `massa-unitel` (publicada a 2026-12-16 16:23 UTC) contém as funções
`exchange` e `checkSandboxOAuth` (com `.trim()` das credenciais) que **não estão no repositório**.
Nenhuma das duas versões expõe uma acção de teste de autenticação. Antes de republicar,
é preciso decidir qual das versões passa a ser a de referência.

## Evidência no sandbox

- 2026-12-15 00:38 UTC: `massa-unitel-webhook` e `massa-unitel-reconcile` responderam `503` a pedidos
  sem token. Com configuração válida a resposta seria `401`; logo, nesse momento a configuração
  sandbox era considerada **incompleta** e a integração estava desactivada.
- Tabela `massa_unitel.attempts`: vazia. Nenhuma cobrança foi tentada.
- Os registos das funções não contêm o `401 invalid_client`; esse resultado veio de uma chamada
  feita fora das funções publicadas e não pode ser reconstituído a partir do sandbox.

## Correcções (ramo `fix/massa-unitel-oauth-diagnostics`)

1. `credentialIssue()` rejeita Consumer Key/Secret com aspas, com prefixo `Basic`, ou já codificados
   em Base64 como `key:secret` (que seriam codificados duas vezes).
2. A rejeição do endpoint de token guarda agora `httpStatus` e o código OAuth normalizado
   (`invalid_client`, `invalid_grant`, …). Nunca guarda `error_description`, cabeçalhos ou tokens.
3. `diagnoseAuthentication()` devolve `{ ok, code, httpStatus, oauthError }`, seguro para registos.
4. Três testes de regressão novos; suite UNITEL: 63/63 a passar.

## Teste real de autenticação — não realizado

- O ambiente de trabalho do Claude não tem acesso de rede a `apigateway.unitel.co.ao`
  nem a `*.supabase.co` (bloqueado pelo proxy de saída).
- As funções publicadas não têm uma acção autenticada para testar só o token, e criar uma
  função de diagnóstico nova já foi bloqueado por revisão de segurança.
- Os segredos no Supabase não são legíveis (correcto) e não devem ser colados na conversa.

## Pedido de escalonamento à UNITEL

Confirmar, para a aplicação da AFROFINTEK no portal de programadores:

1. Estado da subscrição da aplicação à API V2 (activa/aprovada).
2. Se as chaves em uso são **Sandbox Keys** ou **Production Keys** e se pertencem a essa aplicação.
3. Validade do Consumer Key e se o Consumer Secret foi regenerado depois de nos ter sido enviado.
4. Registo do cliente OAuth e permissão para o grant `client_credentials`.
5. URL exacto do token no ambiente de Qualidade: `https://apigateway.unitel.co.ao:9443/oauth2/token`
   (porta 9443, normalmente o Key Manager) ou o endpoint `/token` do gateway.
6. Associação das chaves sandbox à API V2 e o URL base correspondente.
7. Se possível, o registo do lado da UNITEL do pedido rejeitado (data/hora a indicar pela AFROFINTEK).
