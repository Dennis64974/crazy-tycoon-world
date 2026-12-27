# Alien_Scolitex remake (@remake-d): same skeleton (33 bones) + Alien_Idle clip (copied byte-for-byte); clean smooth normals,
# two-tone gradients with crease shading (rust-red carapace / amber belly, teal claws and wings), glowing green eyes.
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); import alien, graft
M = graft.M
n = alien.remake(sys.argv[1], sys.argv[2], {
    'M_Alien_Orange': M('M_Alien_Orange', '#ffffff', 0.5),
    'M_Alien_Cyan': M('M_Alien_Cyan', '#ffffff', 0.42),
    'M_Alien_Eyes': M('M_Alien_Eyes', '#365314', 0.15, 0, '#a3e635', 1.2)},
    subdiv=0, tone={'M_Alien_Orange': ('#b8321c', '#ffa04a'), 'M_Alien_Cyan': ('#0f766e', '#5eead4')}, cavity=6.0)
print('TRIS', n)
