#include <stdio.h>

int main(void) {
    int m[5][5];
    int linha = 0;
    int coluna = 0;
    for (int i = 0; i < 5; i++) {
        for (int j = 0; j < 5; j++) {
            if (scanf("%d", &m[i][j]) != 1) {
                return 0;
            }
            if (m[i][j] == 1) {
                linha = i;
                coluna = j;
            }
        }
    }
    int dist_l = linha >= 2 ? linha - 2 : 2 - linha;
    int dist_c = coluna >= 2 ? coluna - 2 : 2 - coluna;
    printf("%d\n", dist_l + dist_c);
    return 0;
}
