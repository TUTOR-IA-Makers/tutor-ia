#include <stdio.h>

int max_achievable(int num, int t) {
    return num + 2 * t;
}

int main(void) {
    int num, t;
    if (scanf("%d %d", &num, &t) != 2) {
        return 0;
    }
    printf("%d\n", max_achievable(num, t));
    return 0;
}
