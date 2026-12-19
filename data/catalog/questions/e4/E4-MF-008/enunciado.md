Você está jogando Nim com um amigo: há uma pilha com `n` pedras na mesa e vocês alternam turnos retirando de 1 a 3 pedras por vez, começando por você. Quem retirar a última pedra vence a partida.

Implemente uma função com a assinatura `int can_win_nim(int n)` que receba o número inicial de pedras `n` ($1 \le n \le 10^9$) e retorne `1` se você puder vencer assumindo jogo ótimo de ambos os jogadores, ou `0` caso contrário. Na função `main`, leia `n`, chame `can_win_nim(n)` e imprima `true` ou `false`.
