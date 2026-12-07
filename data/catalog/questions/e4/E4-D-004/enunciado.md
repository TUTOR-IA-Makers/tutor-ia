Há `n` amigos sentados em um círculo numerados de `1` a `n` no sentido horário. Começando no amigo `1`, contam-se `k` amigos no sentido horário (incluindo o inicial) e o `k`-ésimo amigo deixa o círculo. O jogo continua a partir do próximo amigo no sentido horário até restar apenas um vencedor.

Implemente uma função recursiva com a assinatura `int find_the_winner(int n, int k)` ($1 \le k \le n \le 500$) que retorne o número do amigo vencedor. Na função `main`, leia `n` e `k`, invoque `find_the_winner(n, k)` e imprima o resultado.
