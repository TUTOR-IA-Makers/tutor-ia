#include <stdio.h>

int main(void) {
    int n[20];
    for (int i = 0; i < 20; i++) {
        if (scanf("%d", &n[i]) != 1) {
            return 0;
        }
    }
    for (int i = 0; i < 10; i++) {
        int temp = n[i];
        n[i] = n[19 - i];
        n[19 - i] = temp;
    }
    for (int i = 0; i < 20; i++) {
        printf("N[%d] = %d\n", i, n[i]);
    }
    return 0;
}
