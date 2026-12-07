#include <stdio.h>

int can_win_nim(int n) {
    return n % 4 != 0;
}

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    printf("%s\n", can_win_nim(n) ? "true" : "false");
    return 0;
}
