#include <stdio.h>

int eh_valido(const char board[9][9], int linha, int col, char digito) {
    int box_r = (linha / 3) * 3;
    int box_c = (col / 3) * 3;
    for (int i = 0; i < 9; i++) {
        if (board[linha][i] == digito || board[i][col] == digito) {
            return 0;
        }
        if (board[box_r + i / 3][box_c + i % 3] == digito) {
            return 0;
        }
    }
    return 1;
}

int solve_sudoku(char board[9][9]) {
    for (int i = 0; i < 9; i++) {
        for (int j = 0; j < 9; j++) {
            if (board[i][j] == '.') {
                for (char d = '1'; d <= '9'; d++) {
                    if (eh_valido(board, i, j, d)) {
                        board[i][j] = d;
                        if (solve_sudoku(board)) {
                            return 1;
                        }
                        board[i][j] = '.';
                    }
                }
                return 0;
            }
        }
    }
    return 1;
}

int main(void) {
    char board[9][9];
    char linha[16];
    for (int i = 0; i < 9; i++) {
        if (scanf("%15s", linha) != 1) {
            return 0;
        }
        for (int j = 0; j < 9; j++) {
            board[i][j] = linha[j];
        }
    }
    solve_sudoku(board);
    for (int i = 0; i < 9; i++) {
        for (int j = 0; j < 9; j++) {
            printf("%c", board[i][j]);
        }
        printf("\n");
    }
    return 0;
}
