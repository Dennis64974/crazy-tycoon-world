# Alien_Oculichrysalis remake (@remake-d): same skeleton + Alien_Idle clip (copied byte-for-byte); clean smooth normals,
# two-tone vertex gradient (ember-red back, golden belly), satin finish, glowing cyan eyes. Run: python3 <this> <src> <dst>
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); import alien, graft
M = graft.M
n = alien.remake(sys.argv[1], sys.argv[2], {
    'M_Alien_Orange': M('M_Alien_Orange', '#ffffff', 0.5),
    'M_Alien_Eyes': M('M_Alien_Eyes', '#0e7490', 0.15, 0, '#22d3ee', 1.0)},
    subdiv=0, tone={'M_Alien_Orange': ('#c4281c', '#ff9a3c')}, cavity=6.0)
print('TRIS', n)
