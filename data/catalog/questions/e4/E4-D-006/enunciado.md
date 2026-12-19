Implemente quatro funções modulares para rotacionar uma matriz quadrada $n \times n$ ($1 \le n \le 20$) em $90^\circ$ no sentido horário diretamente na memória (*in-place*):
- `void trocar(int *a, int *b)`: troca os valores de dois inteiros por referência;
- `void transpor_matriz(int n, int mat[20][20])`: transpõe a matriz quadrada usando `trocar`;
- `void inverter_linhas(int n, int mat[20][20])`: inverte horizontalmente cada linha da matriz usando `trocar`;
- `void rotate(int n, int mat[20][20])`: compõe `transpor_matriz` e `inverter_linhas` para concluir a rotação.

Na função `main`, leia `n` e os elementos da matriz, invoque `rotate(n, mat)` e imprima a matriz rotacionada.
