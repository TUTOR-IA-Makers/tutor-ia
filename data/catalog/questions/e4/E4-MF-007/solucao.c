#include <stdio.h>

int divisor_game(int n) {
    return n % 2 == 0;
}

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    printf("%s\n", divisor_game(n) ? "true" : "false");
    return 0;
}
