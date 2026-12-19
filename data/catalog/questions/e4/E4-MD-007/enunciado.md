Implemente uma função de backtracking recursivo com a assinatura `int solve_sudoku(char board[9][9])` apoiada por uma função auxiliar `int eh_valido(const char board[9][9], int linha, int col, char digito)` que preencha um tabuleiro de Sudoku $9 \times 9$ válido (onde `'.'` representa células vazias), retornando `1` quando encontrar a solução.

Na função `main`, leia as 9 linhas do tabuleiro, invoque `solve_sudoku(board)` e imprima o tabuleiro resolvido.
