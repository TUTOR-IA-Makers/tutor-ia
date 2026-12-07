#include <stdio.h>
#include <string.h>

int main(void) {
    char s[105];
    if (scanf("%100s", s) != 1) {
        return 0;
    }
    int maiusculas = 0;
    int minusculas = 0;
    size_t len = strlen(s);
    for (size_t i = 0; i < len; i++) {
        if (s[i] >= 'A' && s[i] <= 'Z') {
            maiusculas++;
        } else {
            minusculas++;
        }
    }
    for (size_t i = 0; i < len; i++) {
        if (maiusculas > minusculas) {
            if (s[i] >= 'a' && s[i] <= 'z') {
                s[i] = (char)(s[i] - ('a' - 'A'));
            }
        } else {
            if (s[i] >= 'A' && s[i] <= 'Z') {
                s[i] = (char)(s[i] + ('a' - 'A'));
            }
        }
    }
    printf("%s\n", s);
    return 0;
}
