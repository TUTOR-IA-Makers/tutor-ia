#include <stdio.h>

void generate_parenthesis(int n, int abertos, int fechados, char atual[], int pos) {
    if (pos == 2 * n) {
        atual[pos] = '\0';
        printf("%s\n", atual);
        return;
    }
    if (abertos < n) {
        atual[pos] = '(';
        generate_parenthesis(n, abertos + 1, fechados, atual, pos + 1);
    }
    if (fechados < abertos) {
        atual[pos] = ')';
        generate_parenthesis(n, abertos, fechados + 1, atual, pos + 1);
    }
}

int main(void) {
    int n;
    char atual[20];
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    generate_parenthesis(n, 0, 0, atual, 0);
    return 0;
}
