Uma frase é um palíndromo se, após converter todas as letras maiúsculas em minúsculas e remover todos os caracteres não alfanuméricos, ela for lida da mesma forma de frente para trás e de trás para frente.

Implemente três funções modulares:
- `int eh_alfanumerico(char c)`: retorna `1` se `c` for letra (`A-Z`, `a-z`) ou dígito (`0-9`), ou `0` caso contrário;
- `char para_minusculo(char c)`: converte `c` para minúscula caso seja maiúscula;
- `int is_palindrome(const char *s)`: utiliza as funções auxiliares para retornar `1` se `s` for um palíndromo válido, ou `0` caso contrário.

Na função `main`, leia uma linha de texto (até 1000 caracteres), remova o `\n` final, consulte `is_palindrome(s)` e imprima `true` ou `false`.
