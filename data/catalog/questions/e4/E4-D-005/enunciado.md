Você possui uma lista ordenada de todos os inteiros no intervalo `[1, n]` ($1 \le n \le 10^9$). Na primeira rodada, começando da esquerda para a direita, remova o primeiro número e depois alternadamente um sim e um não até o fim da lista. Na segunda rodada, faça o mesmo da direita para a esquerda. Repita alternando as direções até restar apenas um número.

Implemente uma função recursiva com a assinatura `int last_remaining(int n)` que retorne o último número restante. Na função `main`, leia `n`, chame `last_remaining(n)` e imprima o resultado.
