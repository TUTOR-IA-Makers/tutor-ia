O problema das `n`-rainhas consiste em posicionar `n` rainhas em um tabuleiro de xadrez $n \times n$ ($1 \le n \le 9$) de modo que nenhuma rainha ataque outra (mesma linha, coluna ou diagonal).

Implemente três funções:
- `int posicao_segura(const int colunas[], int linha, int col)`: verifica se é válido colocar uma rainha na posição `(linha, col)` dadas as colunas das linhas anteriores;
- `int contar_solucoes(int colunas[], int linha, int n)`: conta recursivamente por backtracking todas as configurações válidas;
- `int total_n_queens(int n)`: inicializa o estado e retorna o total de soluções distintas.

Na função `main`, leia `n`, invoque `total_n_queens(n)` e imprima o resultado.
