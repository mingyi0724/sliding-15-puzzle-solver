"""Exercise the same stdin/stdout interface as the competition grader."""

import subprocess
import sys
import unittest
from pathlib import Path


SOLVER = Path(__file__).with_name("main.py")


class SolverTests(unittest.TestCase):
    def check_board(self, board, expected):
        output = subprocess.check_output([sys.executable, SOLVER], input=board.encode())
        self.assertEqual(output, f"{expected}\n".encode())

    def test_readme(self):
        self.check_board("2 3 7 4\n1 5 0 8\n9 6 10 12\n13 14 11 15\n", 9)

    def test_solved(self):
        self.check_board("1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 0", 0)

    def test_mixed_whitespace(self):
        self.check_board("\n 1 2 3 4\n\n5 6\t7 8\r\n9 10 0 12\n13 14 11   15 \n", 2)

    def test_scrambles(self):
        # The independent bidirectional BFS in test.mjs verifies both counts.
        self.check_board("11 1 3 4 5 0 6 12 10 2 13 7 9 14 8 15", 26)
        self.check_board("9 5 6 3 10 1 11 2 8 14 15 4 13 0 12 7", 30)

    def test_korf_instance_1(self):
        self.check_board("13 6 8 12 15 14 0 10 11 7 4 5 9 1 3 2", 57)

    def test_unsolvable(self):
        self.check_board("1 2 3 4 5 6 7 8 9 10 11 12 13 15 14 0", -1)


if __name__ == "__main__":
    unittest.main()
