#include <stdio.h>

int number_of_steps(int num) {
    if (num == 0) {
        return 0;
    }
    return 1 + (num % 2 == 0 ? number_of_steps(num / 2) : number_of_steps(num - 1));
}

int main(void) {
    int num;
    if (scanf("%d", &num) != 1) {
        return 0;
    }
    printf("%d\n", number_of_steps(num));
    return 0;
}
