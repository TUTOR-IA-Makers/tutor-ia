#include <stdio.h>

int last_remaining(int n) {
    if (n == 1) {
        return 1;
    }
    return 2 * (n / 2 + 1 - last_remaining(n / 2));
}

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    printf("%d\n", last_remaining(n));
    return 0;
}
