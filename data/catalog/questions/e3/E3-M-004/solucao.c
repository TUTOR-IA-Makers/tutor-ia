#include <stdio.h>

int main(void) {
    int coluna;
    char op;
    double m[12][12];
    if (scanf("%d %c", &coluna, &op) != 2) {
        return 0;
    }
    for (int i = 0; i < 12; i++) {
        for (int j = 0; j < 12; j++) {
            if (scanf("%lf", &m[i][j]) != 1) {
                return 0;
            }
        }
    }
    double soma = 0.0;
    for (int i = 0; i < 12; i++) {
        soma += m[i][coluna];
    }
    if (op == 'S') {
        printf("%.1f\n", soma);
    } else {
        printf("%.1f\n", soma / 12.0);
    }
    return 0;
}
