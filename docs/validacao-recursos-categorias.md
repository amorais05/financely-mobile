# Validação de categorias e recursos nativos

## Categoria já existente com proprietário nulo
O backend anterior permitia criar registros com id_usuario nulo. O código novo impede novos casos; a categoria antiga não deve ser atribuída a um usuário por nome ou tentativa. Diagnóstico somente leitura, por administrador autorizado:
```sql
SELECT id_categoria, nome_categoria, id_usuario
FROM categorias
WHERE id_usuario IS NULL
ORDER BY nome_categoria;
```
Confirmar com a equipe o ID, a origem e o proprietário antes de qualquer alteração. Não excluir categorias vinculadas a transações. Não existe migração automática de dados.

## Recursos nativos
Armazenamento local por usuário e lançamento: foto em diretório privado do app, metadados no SecureStore, lembrete via notificações locais. Não sincroniza com Web nem entre aparelhos. A edição deve recuperar recursos, salvar remoções e cancelar lembrete substituído/excluído. A exclusão feita em outro aparelho/Web não remove automaticamente arquivos locais. Dados antigos que nunca foram armazenados não são recuperáveis.

Retestar:
- Criar lançamento com foto, localização e lembrete de 10 s; reabrir edição, fechar/reabrir app e conferir.
- Editar/remover recursos e salvar; cancelar edição não altera recursos já gravados.
- Negar permissões, salvar sem recursos; não duplicar lançamento após falha de armazenamento.
- Excluir lançamento pelo Mobile e verificar cancelamento de lembrete.
- Alternar usuários e verificar isolamento local.
- Criar/editar/excluir categoria própria no Mobile e Web; tentar categoria duplicada, padrão e sessão expirada.
- Rodar npm ci e npm run typecheck; testar iOS/Android.
