# Скругление угла перекрёстка: дуга, вписанная между двумя прямыми бордюрами.
#   python3 tools/survey/fillet.py x1 z1 dx1 dz1 x2 z2 dx2 dz2 R [точек]
# Прямые заданы точкой и направлением ОТ перекрёстка (вдоль бордюра наружу). Печатает пересечение, расстояние от него до точек касания
# и точки дуги от первой прямой ко второй. Радиус подбирают по снимку: расстояние от пересечения до вершины угла = R·(1/sin(угол/2) − 1).
import sys, math
x1, z1, dx1, dz1, x2, z2, dx2, dz2, R = map(float, sys.argv[1:10]); n = int(sys.argv[10]) if len(sys.argv) > 10 else 7
l = math.hypot(dx1, dz1); d1 = (dx1 / l, dz1 / l); l = math.hypot(dx2, dz2); d2 = (dx2 / l, dz2 / l)
det = d1[0] * (-d2[1]) + d2[0] * d1[1]; a = ((x2 - x1) * (-d2[1]) + d2[0] * (z2 - z1)) / det; P = (x1 + d1[0] * a, z1 + d1[1] * a)
half = math.acos(max(-1, min(1, d1[0] * d2[0] + d1[1] * d2[1]))) / 2; t = R / math.tan(half)
bis = (d1[0] + d2[0], d1[1] + d2[1]); l = math.hypot(*bis); C = (P[0] + bis[0] / l * R / math.sin(half), P[1] + bis[1] / l * R / math.sin(half))
A = (P[0] + d1[0] * t, P[1] + d1[1] * t); B = (P[0] + d2[0] * t, P[1] + d2[1] * t)
a0 = math.atan2(A[1] - C[1], A[0] - C[0]); a1 = math.atan2(B[1] - C[1], B[0] - C[0]); da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
print(f'пересечение ({P[0]:.2f}, {P[1]:.2f}), угол {math.degrees(2 * half):.0f}°, до касания {t:.2f} м; от заданных точек до касания: {a - t:.2f} и {math.hypot(B[0] - x2, B[1] - z2) * (1 if (B[0] - x2) * d2[0] + (B[1] - z2) * d2[1] < 0 else -1):.2f} м (плюс — касание ближе к перекрёстку, чем точка)')
print(', '.join(f'[{C[0] + R * math.cos(a0 + da * i / (n - 1)):.2f}, {C[1] + R * math.sin(a0 + da * i / (n - 1)):.2f}]' for i in range(n)))
