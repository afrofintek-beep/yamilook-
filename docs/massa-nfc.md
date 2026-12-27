# Piloto NFC na KOSOLOLA

Usar exclusivamente uma compilação ligada ao sandbox isolado. Não distribuir com credenciais de produção. O ensaio SQL pressupõe lotes vazios. Executar tests/massa-nfc/ledger.mjs com Node na raiz e PGlite 0.3.14. O ensaio local usa o livro inicial e simula permissões. Executar tests/massa-nfc/sandbox.sql apenas na base de teste com as migrações da carteira instaladas.

## Adesão

Confirmar a identidade do comerciante, acesso à carteira de teste e recepção activa. Um operador da base de teste atribui um número de 1 a 20 por conta. Nunca reutilizar uma posição para outro titular. Exemplo parametrizado para uma conta aprovada

```sql
insert into payment_point_private.nfc_merchants(slot,seller,enabled)
select $1,user_id,true from public.payment_point_wallets
where user_id=$2 and merchant and payment_point_private.wallet_access_allowed(user_id);
```

No perfil próprio, abrir MASSA/KUMBU · Receber por NFC. Gravar as cinco etiquetas vazias, verificar individualmente o nome e os seis caracteres da carteira com outra conta e registar a posição física. A ligação pode ser copiada e não autentica o suporte. A leitura por QR abre o mesmo pedido. Para suspender, definir enabled=false em nfc_cards pelo par slot e position ou em nfc_merchants pelo slot. Não alterar seller.

## Aceitação

Em iOS e Android testar leitura, login, valor, revisão, autorização pela chave, saldo, movimentos e reembolso com duas contas. Confirmar que o comerciante vê o crédito na carteira antes de entregar bens fictícios. Repetir após suspensão e após cinco minutos. Verificar que cartões de perfil continuam a abrir perfis. Não aceitar dinheiro ou entregar bens reais.