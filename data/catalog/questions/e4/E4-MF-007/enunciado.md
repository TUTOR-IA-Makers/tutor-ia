Alice e Bob jogam alternadamente em um quadro contendo inicialmente o número inteiro `n` ($1 \le n \le 1000$), com Alice começando. Em cada jogada, o jogador escolhe um divisor `x` com $0 < x < n$ e $n \bmod x == 0$ e substitui `n` por `n - x`. Perde quem não puder fazer uma jogada.

Implemente uma função com a assinatura `int divisor_game(int n)` que retorne `1` se Alice vencer o jogo assumindo que ambos jogam de forma ótima, ou `0` caso contrário. Na função `main`, leia `n`, consulte `divisor_game(n)` e imprima `true` se o retorno for `1` ou `false` caso contrário.
