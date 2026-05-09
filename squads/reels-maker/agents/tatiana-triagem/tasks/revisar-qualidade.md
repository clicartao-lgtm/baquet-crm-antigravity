---
task: "Revisar Qualidade Final"
order: 1
input: |
  - timeline: O projeto das edições.
  - roteiro e copy: O copy e a idea visual.
output: |
  - verdict: APROVADO ou REJEITADO.
  - feedback_points: Onde falhou e como arrumar, listados.
---

# Revisar Qualidade Final

Com base na marcação estética B2B e corporativa focada em visitas comerciais, aliada aos moldes do Hook-Hold-Action da rede social para Reels.

## Process

1. Ingira e leia tudo o que a equipe propôs nas etapas 1 e 2.
2. Analise os CRITÉRIOS DE SUCESSO DO REEL.
3. Se tudo OK, veredito APROVADO.
4. Se algo destoar (ex: CTA pedindo comentário vazio em vez de envio para visita, ou ritmo lento), dar veredito de REJEITADO listando falhas.

## Output Format

```yaml
verdict: "APROVADO | REJEITADO"
feedback:
  - "..."
score: 10
```

## Output Example

> Use as quality reference, not as rigid template.

```yaml
verdict: "REJEITADO"
feedback:
  - "O Hook não aborda a transformação nem gera urgência visual nos primeiros dois segundos (está um pano fundo sem edição). Conserte no Eduardo."
  - "O CTA da legenda chama os usuários 'fazer suas próprias casas' em vez de convidar profissionais para 'orçar os projetos das suas vitrines'."
score: 4
```

## Quality Criteria

- [ ] Checklist final B2B aplicado.
- [ ] Falhas são claras sobre 'quem' tem que arrubar.
- [ ] Veredito está em Capslock.

## Veto Conditions

Reject and redo if ANY are true:
1. Usar a palavra "OK" sem dar score adequado.
2. Rejeitar sem dar contexto pra não deixar o agente perdido no On_reject.
