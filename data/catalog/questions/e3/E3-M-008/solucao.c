#include <stdio.h>

int main(void) {
    char s[1005];
    if (scanf("%1000s", s) != 1) {
        return 0;
    }
    if (s[0] >= 'a' && s[0] <= 'z') {
        s[0] = (char)(s[0] - ('a' - 'A'));
    }
    printf("%s\n", s);
    return 0;
}
