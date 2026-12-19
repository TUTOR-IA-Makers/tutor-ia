#include <stdio.h>

int eh_primo(int x) {
    if (x <= 1) {
        return 0;
    }
    for (int d = 2; d * d <= x; d++) {
        if (x % d == 0) {
            return 0;
        }
    }
    return 1;
}

int main(void) {
    int x;
    if (scanf("%d", &x) != 1) {
        return 0;
    }
    printf("%c\n", eh_primo(x) ? 'S' : 'N');
    return 0;
}
