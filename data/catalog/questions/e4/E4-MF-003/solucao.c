#include <stdio.h>

int sum(int num1, int num2) {
    return num1 + num2;
}

int main(void) {
    int num1, num2;
    if (scanf("%d %d", &num1, &num2) != 2) {
        return 0;
    }
    printf("%d\n", sum(num1, num2));
    return 0;
}
